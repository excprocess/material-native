import { LitElement, css, html, nothing, PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import type { HassEntity, HomeAssistant, LovelaceCardConfig } from '../types/home-assistant';
import type { EntityNameConfig } from '../utils/entity-display';
import { resolveEntityName } from '../utils/entity-display';
import { getLocale } from '../utils/i18n';
import { m3ePress } from '../utils/m3e-press';
import { m3eCollapsibleStyles } from '../utils/m3e-collapsible';
import {
  discoverPlantData,
  resolvePrimaryPlantEntityId,
  type DiscoveredPlantData,
  type PlantMetricKey,
  type PlantSensorOverrides,
} from '../utils/plant-data';
import type { M3EPlantPopup } from '../components/m3e-plant-popup';
import '../components/m3e-plant-popup';
import '../components/m3e-confirm-dialog';
import { openM3EDatePicker } from '../utils/datetime-pickers';

export type PlantCareKind = 'water' | 'fertilize' | 'repot' | 'prune' | 'task';

export interface M3EPlantCardConfig extends LovelaceCardConfig, PlantSensorOverrides {
  /** 'auto' (default): multi-plant when entities/filters set, otherwise single plant */
  mode?: 'auto' | 'single' | 'agenda';
  /** Multi-plant entity list (plant.*) */
  entities?: string[];
  /** Optional card title in multi-plant mode */
  title?: string;
  name?: EntityNameConfig;
  icon?: string;
  /** Auto-discovery filters for multi-plant mode */
  area?: string | string[];
  floor?: string | string[];
  label?: string | string[];
  exclude_label?: string | string[];
  /** Optional explicit todo entity for plant care items */
  todo_entity?: string;
  /** Horizon in days for upcoming tasks (default: 7) */
  days?: number;
  /** Show area filter chips in multi-plant mode (default: true) */
  show_filters?: boolean;
  /** Show sensor-based watering predictions (default: true) */
  show_predictions?: boolean;
  /** Show custom extra tasks from linked todo lists (default: true) */
  show_tasks?: boolean;
  /** Ask confirmation before marking future/sensor tasks done early (default: true) */
  confirm_early?: boolean;
  /** Start plant sub-cards expanded (default: true) */
  expanded?: boolean;
  /** Show inline history chart inside the popup (default: true) */
  show_history?: boolean;
  /** Tap action on plant header: popup (default), more-info, or none */
  tap_action?: 'popup' | 'more-info' | 'none';
}

interface RawTodoItem {
  uid?: string;
  summary: string;
  status?: 'needs_action' | 'completed';
  due?: string;
  description?: string;
}

interface PlantCareTask {
  id: string;
  plantEntityId: string;
  plantName: string;
  kind: PlantCareKind;
  label: string;
  dueDate: Date | null;
  daysDelta: number | null; // <0 overdue, 0 today, >0 future
  dueText: string;
  state: 'overdue' | 'today' | 'upcoming' | 'forecast' | 'awaiting' | 'completed';
  sensorBacked: boolean;
  todoEntityId?: string;
  todoUid?: string;
  todoSummary?: string;
  filled: boolean;
  canUndo?: boolean;
}

interface ResolvedPlantEntry {
  entityId: string;
  name: string;
  areaName: string;
  data: DiscoveredPlantData;
  tasks: PlantCareTask[];
  status: 'overdue' | 'today' | 'awaiting' | 'optimal' | 'offline';
  statusText: string;
  compactBadge: string;
}

interface ConfirmPayload {
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void | Promise<void>;
}

function toStringArray(v?: string | string[]): string[] {
  if (!v) return [];
  if (Array.isArray(v)) return v.map((s) => String(s).trim()).filter(Boolean);
  const s = String(v).trim();
  return s ? [s] : [];
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function diffCalendarDays(target: Date, now: Date): number {
  const a = startOfDay(target).getTime();
  const b = startOfDay(now).getTime();
  return Math.round((a - b) / 86_400_000);
}

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseTodoDate(raw?: string): Date | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  const parsed = Date.parse(trimmed);
  return Number.isNaN(parsed) ? null : new Date(parsed);
}

function detectCareKind(summary: string): PlantCareKind {
  const low = summary.toLowerCase();
  if (/(?:water|annaff|irrig)/.test(low)) return 'water';
  if (/(?:fertil|concim|feed)/.test(low)) return 'fertilize';
  if (/(?:repot|rinvas)/.test(low)) return 'repot';
  if (/(?:prune|pota|trim)/.test(low)) return 'prune';
  return 'task';
}

function careKindIcon(kind: PlantCareKind): string {
  switch (kind) {
    case 'water':
      return 'mdi:water';
    case 'fertilize':
      return 'mdi:lightning-bolt';
    case 'repot':
      return 'mdi:pot-outline';
    case 'prune':
      return 'mdi:content-cut';
    default:
      return 'mdi:checkbox-marked-circle-outline';
  }
}

function careKindLabel(kind: PlantCareKind, isIt: boolean, isNext = false): string {
  if (kind === 'water') {
    if (isNext) return isIt ? 'Prossima annaffiatura' : 'Next watering';
    return isIt ? 'Annaffiatura' : 'Watering';
  }
  if (kind === 'fertilize') return isIt ? 'Concimazione' : 'Fertilize';
  if (kind === 'repot') return isIt ? 'Rinvaso' : 'Repot';
  if (kind === 'prune') return isIt ? 'Potatura' : 'Prune';
  return isIt ? 'Attività' : 'Task';
}

@customElement('m3e-plant-card')
export class M3EPlantCard extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3EPlantCardConfig;
  @state() private _collapsedIds: Record<string, boolean> = {};
  @state() private _areaFilter: string | null = null;
  @state() private _openSnoozeId: string | null = null;
  @state() private _showCompleted = false;
  @state() private _showLater = false;
  @state() private _popupEntityId: string | null = null;
  @state() private _confirmState: ConfirmPayload | null = null;
  @state() private _completedLocal: Record<string, { task: PlantCareTask; completedAt: number; awaitingSensor: boolean }> = {};
  @state() private _snoozedDates: Record<string, string> = {};
  @state() private _todoItemsByEntity: Record<string, RawTodoItem[]> = {};
  @state() private _plantInfoCache: Record<string, Record<string, unknown>> = {};

  @query('m3e-plant-popup') private _popupEl?: M3EPlantPopup;

  private _todoUnsubs = new Map<string, () => void>();
  private _plantInfoRequested = new Set<string>();
  private _prevWatchedStates: Record<string, HassEntity | undefined> = {};

  public static async getConfigElement(): Promise<HTMLElement> {
    await import('../editors/m3e-plant-card-editor');
    return document.createElement('m3e-plant-card-editor');
  }

  public static getStubConfig(hass?: HomeAssistant): M3EPlantCardConfig {
    const plants = hass ? Object.keys(hass.states).filter((id) => id.startsWith('plant.')) : [];
    if (plants.length >= 2) {
      return {
        type: 'custom:m3e-plant-card',
        mode: 'agenda',
        entities: plants.slice(0, 4),
        days: 7,
        show_filters: true,
        show_predictions: true,
        show_tasks: true,
        expanded: true,
        show_history: true,
        tap_action: 'popup',
      };
    }
    const plantId =
      plants[0] ??
      (hass
        ? Object.keys(hass.states).find(
            (id) =>
              id.startsWith('sensor.') &&
              (hass.states[id]?.attributes.device_class === 'moisture' ||
                id.toLowerCase().includes('moisture')),
          )
        : undefined);
    return {
      type: 'custom:m3e-plant-card',
      mode: 'auto',
      entity: plantId ?? 'plant.monstera',
      expanded: true,
      show_history: true,
      tap_action: 'popup',
    };
  }

  public static getEntitySuggestion(
    hass: HomeAssistant,
    entityId: string,
  ): { config: M3EPlantCardConfig } | null {
    if (entityId.startsWith('plant.')) {
      return { config: { type: 'custom:m3e-plant-card', entity: entityId } };
    }
    if (entityId.startsWith('sensor.')) {
      const dc = String(hass?.states?.[entityId]?.attributes?.device_class ?? '').toLowerCase();
      if (dc === 'moisture') {
        return { config: { type: 'custom:m3e-plant-card', entity: entityId } };
      }
    }
    return null;
  }

  public setConfig(config: M3EPlantCardConfig): void {
    if (!config) {
      throw new Error('m3e-plant-card: invalid configuration');
    }
    const hasMulti =
      config.mode === 'agenda' ||
      (Array.isArray(config.entities) && config.entities.length > 0) ||
      Boolean(config.area || config.floor || config.label || config.exclude_label);
    if (!hasMulti && !resolvePrimaryPlantEntityId(config)) {
      throw new Error('m3e-plant-card: entity, entities, or area filter is required');
    }
    this._config = {
      mode: 'auto',
      days: 7,
      show_filters: true,
      show_predictions: true,
      show_tasks: true,
      confirm_early: true,
      expanded: true,
      show_history: true,
      tap_action: 'popup',
      ...config,
    };
    this._collapsedIds = {};
  }

  public getCardSize(): number {
    return this._isMultiMode() ? 5 : 2;
  }

  public getGridOptions() {
    return { rows: 'auto' as const, min_rows: 2, columns: 12, min_columns: 6 };
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._unsubscribeAllTodos();
    this._popupEl?.forceClose();
  }

  private _unsubscribeAllTodos(): void {
    for (const unsub of this._todoUnsubs.values()) {
      try {
        unsub();
      } catch {
        // ignore
      }
    }
    this._todoUnsubs.clear();
  }

  private _isMultiMode(): boolean {
    const cfg = this._config;
    if (!cfg) return false;
    if (cfg.mode === 'agenda') return true;
    if (cfg.mode === 'single') return false;
    if (Array.isArray(cfg.entities) && cfg.entities.length > 1) return true;
    if (cfg.area || cfg.floor || cfg.label || cfg.exclude_label) return true;
    return !resolvePrimaryPlantEntityId(cfg);
  }

  private _resolveAreaName(entityId: string): string {
    if (!this.hass) return '';
    const reg = this.hass.entities?.[entityId];
    const devArea = reg?.device_id ? this.hass.devices?.[reg.device_id]?.area_id : undefined;
    const areaId = reg?.area_id || devArea;
    if (!areaId) return '';
    return this.hass.areas?.[areaId]?.name || areaId;
  }

  private _resolvePlantEntityIds(): string[] {
    const cfg = this._config;
    if (!cfg) return [];
    if (!this._isMultiMode()) {
      const single = resolvePrimaryPlantEntityId(cfg);
      return single ? [single] : [];
    }

    const explicit = Array.isArray(cfg.entities)
      ? cfg.entities.map((s) => String(s).trim()).filter(Boolean)
      : [];
    const candidates =
      explicit.length > 0
        ? Array.from(new Set(explicit))
        : Object.keys(this.hass?.states ?? {}).filter((id) => id.startsWith('plant.'));

    const areaFilters = toStringArray(cfg.area).map((s) => s.toLowerCase());
    const floorFilters = toStringArray(cfg.floor).map((s) => s.toLowerCase());
    const labelFilters = toStringArray(cfg.label).map((s) => s.toLowerCase());
    const excludeLabels = toStringArray(cfg.exclude_label).map((s) => s.toLowerCase());

    return candidates.filter((eid) => {
      const reg = this.hass?.entities?.[eid] as
        | { area_id?: string | null; device_id?: string | null; labels?: string[] }
        | undefined;
      const dev = reg?.device_id
        ? (this.hass?.devices?.[reg.device_id] as
            | { area_id?: string | null; labels?: string[] }
            | undefined)
        : undefined;
      const areaId = reg?.area_id || dev?.area_id || '';
      const areaObj = areaId
        ? (this.hass?.areas?.[areaId] as { name?: string; floor_id?: string } | undefined)
        : undefined;
      const areaName = (areaObj?.name || areaId || '').toLowerCase();
      const floorId = (areaObj?.floor_id || '').toLowerCase();
      const labels = new Set([
        ...(Array.isArray(reg?.labels) ? reg.labels : []),
        ...(Array.isArray(dev?.labels) ? dev.labels : []),
      ].map((l) => l.toLowerCase()));

      if (areaFilters.length > 0) {
        if (!areaFilters.some((f) => f === areaId.toLowerCase() || f === areaName)) return false;
      }
      if (floorFilters.length > 0) {
        if (!floorId || !floorFilters.includes(floorId)) return false;
      }
      if (labelFilters.length > 0) {
        if (!labelFilters.some((f) => labels.has(f))) return false;
      }
      if (excludeLabels.length > 0) {
        if (excludeLabels.some((f) => labels.has(f))) return false;
      }
      return true;
    });
  }

  private _discoverLinkedTodoIds(plantIds: string[]): string[] {
    const out = new Set<string>();
    const cfgTodo = this._config?.todo_entity?.trim();
    if (cfgTodo && this.hass?.states[cfgTodo]) out.add(cfgTodo);
    if (!this.hass) return Array.from(out);

    const allTodos = Object.keys(this.hass.states).filter((id) => id.startsWith('todo.'));
    for (const pid of plantIds) {
      const info = this._plantInfoCache[pid];
      const infoTodo = typeof info?.todo_entity === 'string' ? info.todo_entity.trim() : '';
      if (infoTodo && this.hass.states[infoTodo]) out.add(infoTodo);

      const devId = this.hass.entities?.[pid]?.device_id;
      const slug = pid.replace(/^plant\./, '');
      for (const tid of allTodos) {
        if (devId && this.hass.entities?.[tid]?.device_id === devId) {
          out.add(tid);
        } else if (tid.includes(slug)) {
          out.add(tid);
        }
      }
    }
    return Array.from(out);
  }

  protected override updated(changedProps: PropertyValues): void {
    super.updated(changedProps);
    if (!this.hass || !this._config) return;
    if (changedProps.has('hass') || changedProps.has('_config')) {
      const plantIds = this._resolvePlantEntityIds();
      this._syncPlantInfoRequests(plantIds);
      this._syncTodoSubscriptions(this._discoverLinkedTodoIds(plantIds));
    }
  }

  private _syncPlantInfoRequests(plantIds: string[]): void {
    const callWS = this.hass?.callWS;
    if (typeof callWS !== 'function') return;
    for (const pid of plantIds) {
      if (!pid.startsWith('plant.') || this._plantInfoRequested.has(pid)) continue;
      this._plantInfoRequested.add(pid);
      void callWS<{ result?: Record<string, unknown> } & Record<string, unknown>>({
        type: 'plant/get_info',
        entity_id: pid,
      })
        .then((res) => {
          const payload = (res?.result ?? res) as Record<string, unknown> | undefined;
          if (payload && typeof payload === 'object') {
            this._plantInfoCache = { ...this._plantInfoCache, [pid]: payload };
          }
        })
        .catch(() => {
          // Non-Olen or native plant entities do not expose plant/get_info
        });
    }
  }

  private _syncTodoSubscriptions(todoIds: string[]): void {
    const desired = new Set(todoIds);
    for (const [id, unsub] of this._todoUnsubs.entries()) {
      if (!desired.has(id)) {
        try {
          unsub();
        } catch {
          // ignore
        }
        this._todoUnsubs.delete(id);
      }
    }

    const subFn = this.hass?.connection?.subscribeMessage;
    if (typeof subFn !== 'function') return;

    for (const tid of desired) {
      if (this._todoUnsubs.has(tid)) continue;
      this._todoUnsubs.set(tid, () => {});
      void subFn<{ items?: RawTodoItem[] }>(
        (msg) => {
          const items = Array.isArray(msg?.items) ? msg.items : [];
          this._todoItemsByEntity = { ...this._todoItemsByEntity, [tid]: items };
        },
        { type: 'todo/item/subscribe', entity_id: tid },
      )
        .then((unsub) => {
          if (desired.has(tid) && this.isConnected) {
            this._todoUnsubs.set(tid, unsub);
          } else {
            try {
              unsub();
            } catch {
              // ignore
            }
          }
        })
        .catch(() => {
          this._todoUnsubs.delete(tid);
        });
    }
  }

  protected shouldUpdate(changedProps: PropertyValues): boolean {
    if (
      changedProps.has('_config') ||
      changedProps.has('_collapsedIds') ||
      changedProps.has('_areaFilter') ||
      changedProps.has('_openSnoozeId') ||
      changedProps.has('_showCompleted') ||
      changedProps.has('_showLater') ||
      changedProps.has('_popupEntityId') ||
      changedProps.has('_confirmState') ||
      changedProps.has('_completedLocal') ||
      changedProps.has('_snoozedDates') ||
      changedProps.has('_todoItemsByEntity') ||
      changedProps.has('_plantInfoCache')
    ) {
      return true;
    }

    if (changedProps.has('hass') && this._config && this.hass) {
      const oldHass = changedProps.get('hass') as HomeAssistant | undefined;
      if (!oldHass) return true;
      if (oldHass.language !== this.hass.language) return true;
      if (oldHass.themes?.darkMode !== this.hass.themes?.darkMode) return true;

      const plantIds = this._resolvePlantEntityIds();
      const watched = new Set<string>(plantIds);
      for (const pid of plantIds) {
        const d = discoverPlantData(this.hass, this._overridesForPlant(pid));
        for (const wid of d.watchedIds) watched.add(wid);
      }
      for (const tid of this._discoverLinkedTodoIds(plantIds)) watched.add(tid);

      let changed = false;
      for (const id of watched) {
        const next = this.hass.states[id];
        if (next !== this._prevWatchedStates[id]) {
          this._prevWatchedStates[id] = next;
          changed = true;
        }
      }
      return changed;
    }
    return false;
  }

  private _overridesForPlant(entityId: string): PlantSensorOverrides {
    const cfg = this._config;
    if (!cfg) return { entity: entityId };
    const isSingle = !this._isMultiMode() && entityId === resolvePrimaryPlantEntityId(cfg);
    if (isSingle) return cfg;
    return {
      entity: entityId,
      show_env_charts: cfg.show_env_charts,
      show_battery_chart: cfg.show_battery_chart,
    };
  }

  private _formatDueLabel(
    daysDelta: number | null,
    dueDate: Date | null,
    isForecast: boolean,
    isIt: boolean,
  ): string {
    const locale = this.hass ? getLocale(this.hass) : isIt ? 'it' : 'en';
    const shortDate = dueDate
      ? dueDate.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' })
      : '';

    if (daysDelta === null) return shortDate || (isIt ? 'Pianificato' : 'Scheduled');
    if (daysDelta < 0) {
      const n = Math.abs(daysDelta);
      return isIt
        ? n === 1
          ? '1 giorno di ritardo'
          : `${n} giorni di ritardo`
        : n === 1
          ? '1 day overdue'
          : `${n} days overdue`;
    }
    if (daysDelta === 0) {
      return isIt ? 'Scade oggi' : 'Due today';
    }
    if (isForecast) {
      return isIt
        ? daysDelta === 1
          ? '~1 giorno a questo ritmo'
          : `~${daysDelta} giorni a questo ritmo`
        : daysDelta === 1
          ? '~1 day at current rate'
          : `~${daysDelta} days at current rate`;
    }
    if (daysDelta === 1) {
      return isIt
        ? shortDate
          ? `Domani · ${shortDate}`
          : 'Domani'
        : shortDate
          ? `Tomorrow · ${shortDate}`
          : 'Tomorrow';
    }
    return isIt
      ? shortDate
        ? `Tra ${daysDelta} giorni · ${shortDate}`
        : `Tra ${daysDelta} giorni`
      : shortDate
        ? `In ${daysDelta} days · ${shortDate}`
        : `In ${daysDelta} days`;
  }

  private _buildTasksForPlant(
    entityId: string,
    plantName: string,
    data: DiscoveredPlantData,
    isIt: boolean,
  ): { active: PlantCareTask[]; later: PlantCareTask[]; completedToday: PlantCareTask[] } {
    const cfg = this._config!;
    const now = new Date();
    const horizon = Math.max(1, Number(cfg.days ?? 7));
    const hasMoistureSensor = data.metrics.some((m) => m.key === 'moisture');
    const active: PlantCareTask[] = [];
    const later: PlantCareTask[] = [];
    const completedToday: PlantCareTask[] = [];

    const slug = entityId.replace(/^plant\./, '').toLowerCase();
    const devId = this.hass?.entities?.[entityId]?.device_id;
    const todoIds = this._discoverLinkedTodoIds([entityId]);
    let hasWaterTask = false;

    for (const tid of todoIds) {
      const items = this._todoItemsByEntity[tid] ?? [];
      const sameDevice = Boolean(devId && this.hass?.entities?.[tid]?.device_id === devId);
      for (const item of items) {
        const summary = String(item.summary ?? '').trim();
        if (!summary) continue;
        const lowSum = summary.toLowerCase();
        const matchesPlant =
          sameDevice ||
          tid.toLowerCase().includes(slug) ||
          lowSum.includes(plantName.toLowerCase()) ||
          lowSum.includes(slug.replace(/_/g, ' '));
        if (!matchesPlant && (todoIds.length > 1 || this._isMultiMode())) continue;

        const kind = detectCareKind(summary);
        if (kind === 'task' && cfg.show_tasks === false) continue;

        const taskId = `todo:${tid}:${item.uid || summary}`;
        const localDone = this._completedLocal[taskId];
        const isCompleted = item.status === 'completed' || (Boolean(localDone) && !localDone.awaitingSensor);
        const snoozedRaw = this._snoozedDates[taskId];
        const dueDate = parseTodoDate(snoozedRaw || item.due);
        const daysDelta = dueDate ? diffCalendarDays(dueDate, now) : null;
        const sensorBacked = kind === 'water' && hasMoistureSensor;

        if (kind === 'water') hasWaterTask = true;

        const cleanLabel =
          kind === 'task'
            ? summary.replace(/^task\s*:\s*/i, '').trim() || careKindLabel('task', isIt)
            : careKindLabel(kind, isIt);

        if (isCompleted) {
          completedToday.push({
            id: taskId,
            plantEntityId: entityId,
            plantName,
            kind,
            label: cleanLabel,
            dueDate,
            daysDelta,
            dueText: isIt ? 'Completata oggi' : 'Completed today',
            state: 'completed',
            sensorBacked,
            todoEntityId: tid,
            todoUid: item.uid,
            todoSummary: summary,
            filled: false,
            canUndo: true,
          });
          continue;
        }

        const isAwaiting = Boolean(localDone?.awaitingSensor);
        const stateKind: PlantCareTask['state'] = isAwaiting
          ? 'awaiting'
          : daysDelta !== null && daysDelta < 0
            ? 'overdue'
            : daysDelta === 0
              ? 'today'
              : 'upcoming';

        const task: PlantCareTask = {
          id: taskId,
          plantEntityId: entityId,
          plantName,
          kind,
          label: cleanLabel,
          dueDate,
          daysDelta,
          dueText: isAwaiting
            ? isIt
              ? 'Fatto oggi · in attesa sensore'
              : 'Done today · awaiting sensor'
            : this._formatDueLabel(daysDelta, dueDate, false, isIt),
          state: stateKind,
          sensorBacked,
          todoEntityId: tid,
          todoUid: item.uid,
          todoSummary: summary,
          filled: stateKind === 'overdue' || stateKind === 'today',
          canUndo: isAwaiting,
        };

        if (daysDelta !== null && daysDelta > horizon && !isAwaiting) {
          later.push(task);
        } else {
          active.push(task);
        }
      }
    }

    // Fallback / prediction from Olen next_watering or moisture problem when no explicit todo watering exists
    if (!hasWaterTask && !data.isOffline && cfg.show_predictions !== false) {
      const taskId = `water:${entityId}`;
      const localDone = this._completedLocal[taskId];
      const snoozedRaw = this._snoozedDates[taskId];
      const moistureMetric = data.metrics.find((m) => m.key === 'moisture');
      const moistureProblem = Boolean(moistureMetric?.isProblem && moistureMetric.problemKind === 'low');

      if (localDone && !localDone.awaitingSensor) {
        completedToday.push({
          ...localDone.task,
          state: 'completed',
          dueText: isIt ? 'Completata oggi' : 'Completed today',
          filled: false,
          canUndo: true,
        });
      } else if (data.nextWatering || moistureProblem) {
        const dueDate = snoozedRaw
          ? parseTodoDate(snoozedRaw)
          : data.nextWatering?.date ?? (moistureProblem ? startOfDay(now) : null);
        const daysDelta = dueDate ? diffCalendarDays(dueDate, now) : moistureProblem ? 0 : null;
        const isAwaiting = Boolean(localDone?.awaitingSensor);
        const isOverdue = !isAwaiting && ((daysDelta !== null && daysDelta < 0) || (data.nextWatering?.isOverdue && !snoozedRaw));
        const isToday = !isAwaiting && !isOverdue && (daysDelta === 0 || moistureProblem);
        const isForecast = !isAwaiting && !isOverdue && !isToday && hasMoistureSensor;

        const stateKind: PlantCareTask['state'] = isAwaiting
          ? 'awaiting'
          : isOverdue
            ? 'overdue'
            : isToday
              ? 'today'
              : isForecast
                ? 'forecast'
                : 'upcoming';

        const task: PlantCareTask = {
          id: taskId,
          plantEntityId: entityId,
          plantName,
          kind: 'water',
          label: careKindLabel('water', isIt, !isOverdue && !isToday && !isAwaiting),
          dueDate,
          daysDelta,
          dueText: isAwaiting
            ? isIt
              ? 'Fatto oggi · in attesa sensore'
              : 'Done today · awaiting sensor'
            : this._formatDueLabel(daysDelta, dueDate, isForecast, isIt),
          state: stateKind,
          sensorBacked: hasMoistureSensor,
          filled: stateKind === 'overdue' || stateKind === 'today',
          canUndo: isAwaiting,
        };

        if (daysDelta !== null && daysDelta > horizon && !isAwaiting && !isOverdue && !isToday) {
          later.push(task);
        } else {
          active.push(task);
        }
      }
    }

    const rank = (s: PlantCareTask['state']) =>
      s === 'overdue' ? 0 : s === 'today' ? 1 : s === 'awaiting' ? 2 : s === 'upcoming' ? 3 : 4;
    active.sort((a, b) => rank(a.state) - rank(b.state));
    return { active, later, completedToday };
  }

  private _resolveEntries(isIt: boolean): {
    entries: ResolvedPlantEntry[];
    allLater: PlantCareTask[];
    allCompleted: PlantCareTask[];
    areas: string[];
  } {
    const ids = this._resolvePlantEntityIds();
    const entries: ResolvedPlantEntry[] = [];
    const allLater: PlantCareTask[] = [];
    const allCompleted: PlantCareTask[] = [];
    const areaSet = new Set<string>();

    for (const eid of ids) {
      const overrides = this._overridesForPlant(eid);
      const data = discoverPlantData(this.hass, overrides);
      const ent = this.hass?.states[eid];
      const name = resolveEntityName(
        this.hass,
        ent,
        !this._isMultiMode() ? this._config?.name : undefined,
        eid,
      );
      const areaName = this._resolveAreaName(eid);
      if (areaName) areaSet.add(areaName);

      const { active, later, completedToday } = this._buildTasksForPlant(eid, name, data, isIt);
      allLater.push(...later);
      allCompleted.push(...completedToday);

      const hasOverdue = active.some((t) => t.state === 'overdue');
      const hasToday = active.some((t) => t.state === 'today');
      const hasAwaiting = active.some((t) => t.state === 'awaiting');

      const status: ResolvedPlantEntry['status'] = data.isOffline
        ? 'offline'
        : hasOverdue
          ? 'overdue'
          : hasToday
            ? 'today'
            : hasAwaiting
              ? 'awaiting'
              : 'optimal';

      const statusHead =
        status === 'offline'
          ? 'Offline'
          : status === 'overdue'
            ? isIt
              ? 'Cura in ritardo'
              : 'Care overdue'
            : status === 'today'
              ? isIt
                ? 'In scadenza oggi'
                : 'Due today'
              : status === 'awaiting'
                ? isIt
                  ? 'In attesa sensore'
                  : 'Awaiting sensor'
                : data.hasProblem
                  ? data.problemSummary
                  : isIt
                    ? 'Ottimale'
                    : 'Optimal';

      const statusText =
        data.species && status !== 'offline' ? `${statusHead} · ${data.species}` : statusHead;

      const topTask = active[0];
      const compactBadge =
        status === 'offline'
          ? 'Offline'
          : topTask?.state === 'overdue' && topTask.daysDelta !== null
            ? isIt
              ? `${Math.abs(topTask.daysDelta)}g ritardo`
              : `${Math.abs(topTask.daysDelta)}d overdue`
            : topTask?.state === 'today'
              ? isIt
                ? 'Oggi'
                : 'Today'
              : topTask?.state === 'awaiting'
                ? isIt
                  ? 'In attesa'
                  : 'Awaiting'
                : topTask?.daysDelta !== null && topTask?.daysDelta !== undefined
                  ? isIt
                    ? `${topTask.daysDelta}g`
                    : `${topTask.daysDelta}d`
                  : isIt
                    ? 'OK'
                    : 'OK';

      entries.push({
        entityId: eid,
        name,
        areaName,
        data,
        tasks: active,
        status,
        statusText,
        compactBadge,
      });
    }

    const pRank = (s: ResolvedPlantEntry['status']) =>
      s === 'overdue' ? 0 : s === 'today' ? 1 : s === 'awaiting' ? 2 : s === 'optimal' ? 3 : 4;
    if (this._isMultiMode()) {
      entries.sort((a, b) => pRank(a.status) - pRank(b.status));
    }

    return {
      entries,
      allLater,
      allCompleted,
      areas: Array.from(areaSet),
    };
  }

  private async _executeTaskDone(task: PlantCareTask): Promise<void> {
    if (this.hass) {
      if (task.todoEntityId && (task.todoUid || task.todoSummary)) {
        await this.hass.callService('todo', 'update_item', {
          entity_id: task.todoEntityId,
          item: task.todoUid || task.todoSummary,
          status: 'completed',
        });
      } else if (task.plantEntityId.startsWith('plant.')) {
        try {
          await this.hass.callService('plant', 'mark_cared', {
            entity_id: task.plantEntityId,
            care_type: task.kind,
          });
        } catch {
          // Graceful fallback when plant.mark_cared is not registered
        }
      }
    }
    this._completedLocal = {
      ...this._completedLocal,
      [task.id]: {
        task,
        completedAt: Date.now(),
        awaitingSensor: task.sensorBacked,
      },
    };
    if (this._openSnoozeId === task.id) this._openSnoozeId = null;
  }

  private async _executeTaskUndo(task: PlantCareTask): Promise<void> {
    if (this.hass && task.todoEntityId && (task.todoUid || task.todoSummary)) {
      try {
        await this.hass.callService('todo', 'update_item', {
          entity_id: task.todoEntityId,
          item: task.todoUid || task.todoSummary,
          status: 'needs_action',
        });
      } catch {
        // ignore
      }
    }
    const next = { ...this._completedLocal };
    delete next[task.id];
    this._completedLocal = next;
  }

  private _onTaskDoneClick(task: PlantCareTask, isIt: boolean): void {
    if (task.canUndo) {
      void this._executeTaskUndo(task);
      return;
    }
    const isEarly = task.daysDelta !== null && task.daysDelta > 0;
    if (this._config?.confirm_early !== false && isEarly) {
      this._confirmState = {
        title: isIt ? `Segna "${task.label}" come fatto?` : `Mark "${task.label}" as done?`,
        message: isIt
          ? `${task.plantName} non è ancora in scadenza (${task.dueText}). Vuoi registrare comunque la cura?`
          : `${task.plantName} is not due yet (${task.dueText}). Record this care action anyway?`,
        confirmLabel: isIt ? 'Conferma' : 'Confirm',
        onConfirm: () => this._executeTaskDone(task),
      };
      return;
    }
    void this._executeTaskDone(task);
  }

  private async _applySnooze(task: PlantCareTask, targetIsoDate: string): Promise<void> {
    if (this.hass && task.todoEntityId && (task.todoUid || task.todoSummary)) {
      try {
        await this.hass.callService('todo', 'update_item', {
          entity_id: task.todoEntityId,
          item: task.todoUid || task.todoSummary,
          due_date: targetIsoDate,
        });
      } catch {
        // ignore
      }
    }
    this._snoozedDates = { ...this._snoozedDates, [task.id]: targetIsoDate };
    this._openSnoozeId = null;
  }

  private _snoozeByDays(task: PlantCareTask, addDays: number): void {
    const base = task.dueDate && task.dueDate.getTime() > Date.now() ? task.dueDate : new Date();
    const next = new Date(base.getFullYear(), base.getMonth(), base.getDate() + addDays);
    void this._applySnooze(task, toIsoDate(next));
  }

  private _onWaterAllClick(dueWaterings: PlantCareTask[], isIt: boolean): void {
    if (dueWaterings.length === 0) return;
    this._confirmState = {
      title: isIt
        ? `Annaffiare ${dueWaterings.length} piante?`
        : `Water ${dueWaterings.length} plants?`,
      message: isIt
        ? `Verranno segnate come completate le annaffiature di: ${dueWaterings.map((t) => t.plantName).join(', ')}.`
        : `Mark watering done for: ${dueWaterings.map((t) => t.plantName).join(', ')}.`,
      confirmLabel: isIt ? 'Annaffia tutte' : 'Water all',
      onConfirm: async () => {
        for (const t of dueWaterings) {
          await this._executeTaskDone(t);
        }
      },
    };
  }

  private async _openPlantPopup(
    entityId: string,
    originEl?: HTMLElement | null,
    initialMetric?: PlantMetricKey,
  ): Promise<void> {
    if (!this._config) return;
    const action = this._config.tap_action ?? 'popup';
    if (action === 'none') return;
    if (action === 'more-info') {
      this.dispatchEvent(
        new CustomEvent('hass-more-info', {
          bubbles: true,
          composed: true,
          detail: { entityId },
        }),
      );
      return;
    }
    this._popupEntityId = entityId;
    await this.updateComplete;
    void this._popupEl?.open(originEl?.getBoundingClientRect() ?? null, initialMetric);
  }

  private _isPlantCollapsed(entityId: string): boolean {
    if (entityId in this._collapsedIds) return this._collapsedIds[entityId];
    return this._config?.expanded === false;
  }

  private _togglePlantCollapsed(entityId: string, e: Event): void {
    e.stopPropagation();
    const cur = this._isPlantCollapsed(entityId);
    this._collapsedIds = { ...this._collapsedIds, [entityId]: !cur };
  }

  private _renderCareRow(task: PlantCareTask, isIt: boolean) {
    const snoozeOpen = this._openSnoozeId === task.id;
    const rowCls =
      task.state === 'overdue' || task.state === 'today'
        ? 'is-overdue'
        : task.state === 'awaiting'
          ? 'is-snoozed'
          : '';
    const dueCls =
      task.state === 'overdue' || task.state === 'today'
        ? 'is-overdue'
        : task.state === 'forecast'
          ? 'is-forecast'
          : task.state === 'awaiting'
            ? 'is-snoozed'
            : '';

    const defaultDate = toIsoDate(new Date(Date.now() + 2 * 86_400_000));

    return html`
      <div class="care-row ${rowCls}" data-task-id=${task.id}>
        <div class="care-row-main">
          <ha-icon class="care-ico" .icon=${careKindIcon(task.kind)}></ha-icon>
          <div class="care-text">
            <div class="care-line1">
              <span class="care-label">${task.label}</span>
              ${task.sensorBacked
                ? html`<span class="sensor-pill">${isIt ? 'sensore' : 'sensor'}</span>`
                : nothing}
            </div>
            <span class="care-due ${dueCls}">${task.dueText}</span>
          </div>
          <div class="care-actions">
            <button
              type="button"
              class="snooze-btn ${snoozeOpen ? 'is-open' : ''}"
              aria-label=${isIt ? 'Posticipa' : 'Snooze'}
              aria-expanded=${String(snoozeOpen)}
              @pointerdown=${m3ePress}
              @click=${(e: Event) => {
                e.stopPropagation();
                this._openSnoozeId = snoozeOpen ? null : task.id;
              }}
            >
              <ha-icon icon="mdi:clock-outline"></ha-icon>
            </button>
            <button
              type="button"
              class="done-btn ${task.filled ? 'is-filled' : 'is-tonal'}"
              @pointerdown=${m3ePress}
              @click=${(e: Event) => {
                e.stopPropagation();
                this._onTaskDoneClick(task, isIt);
              }}
            >
              ${task.canUndo
                ? isIt
                  ? 'Annulla'
                  : 'Undo'
                : isIt
                  ? 'Fatto'
                  : 'Done'}
            </button>
          </div>
        </div>

        ${snoozeOpen
          ? html`
              <div class="snooze-bar" @click=${(e: Event) => e.stopPropagation()}>
                <button
                  type="button"
                  class="snooze-chip"
                  @click=${() => this._snoozeByDays(task, 1)}
                >
                  ${isIt ? '+1g' : '+1d'}
                </button>
                <button
                  type="button"
                  class="snooze-chip"
                  @click=${() => this._snoozeByDays(task, 3)}
                >
                  ${isIt ? '+3g' : '+3d'}
                </button>
                <button
                  type="button"
                  class="snooze-chip"
                  @click=${() => this._snoozeByDays(task, 7)}
                >
                  ${isIt ? '+1 sett' : '+1 wk'}
                </button>
                <button
                  type="button"
                  class="snooze-chip is-skip"
                  @click=${() => this._snoozeByDays(task, 14)}
                >
                  ${isIt ? 'Salta' : 'Skip'}
                </button>
                <button
                  type="button"
                  class="snooze-date"
                  aria-label=${isIt ? 'Scegli data' : 'Pick date'}
                  @pointerdown=${m3ePress}
                  @click=${async () => {
                    const picked = await openM3EDatePicker({
                      value: defaultDate,
                      locale: isIt ? 'it' : 'en',
                    });
                    if (picked) void this._applySnooze(task, picked);
                  }}
                >
                  <ha-icon icon="mdi:calendar-outline"></ha-icon>
                  <span>${defaultDate}</span>
                </button>
              </div>
            `
          : nothing}
      </div>
    `;
  }

  private _renderPlantBlock(entry: ResolvedPlantEntry, isMulti: boolean, isIt: boolean) {
    const collapsed = this._isPlantCollapsed(entry.entityId);
    const subCls =
      entry.status === 'overdue' || entry.status === 'today'
        ? 'is-problem'
        : entry.status === 'awaiting'
          ? 'is-snoozed'
          : '';
    const hasCareRows = entry.tasks.length > 0;

    return html`
      <div
        class="plant-block ${entry.status === 'offline' ? 'is-offline' : ''}"
        data-plant-id=${entry.entityId}
      >
        <div
          class="pg-top"
          role="button"
          tabindex=${entry.data.isOffline ? -1 : 0}
          aria-label="${entry.name}, ${entry.statusText}"
          @click=${(e: MouseEvent) => {
            if (entry.data.isOffline) return;
            if ((e.target as HTMLElement | null)?.closest('button')) return;
            void this._openPlantPopup(entry.entityId, e.currentTarget as HTMLElement);
          }}
          @keydown=${(e: KeyboardEvent) => {
            if ((e.key === 'Enter' || e.key === ' ') && !entry.data.isOffline) {
              e.preventDefault();
              void this._openPlantPopup(entry.entityId, e.currentTarget as HTMLElement);
            }
          }}
        >
          <div class="pg-avatar ${entry.status === 'overdue' ? 'is-problem' : ''}">
            ${entry.data.pictureUrl
              ? html`<img src=${entry.data.pictureUrl} alt="" loading="lazy" />`
              : html`<ha-icon .icon=${this._config?.icon || 'mdi:leaf'}></ha-icon>`}
          </div>

          <div class="pg-meta">
            <div class="pg-title-row">
              <span class="pg-title">${entry.name}</span>
              ${isMulti && entry.areaName
                ? html`<span class="pg-area">${entry.areaName}</span>`
                : nothing}
            </div>
            <span class="pg-sub ${subCls}">${entry.statusText}</span>
          </div>

          <span class="pg-right-badge ${entry.status === 'overdue' || entry.status === 'today' ? 'is-overdue' : ''}">
            ${entry.compactBadge}
          </span>

          ${hasCareRows
            ? html`
                <button
                  type="button"
                  class="pg-expand-btn m3e-collapsible-trigger ${collapsed ? '' : 'is-expanded'}"
                  aria-expanded=${String(!collapsed)}
                  aria-label=${collapsed
                    ? isIt
                      ? 'Espandi cure'
                      : 'Expand care'
                    : isIt
                      ? 'Comprimi cure'
                      : 'Collapse care'}
                  @click=${(e: Event) => this._togglePlantCollapsed(entry.entityId, e)}
                >
                  <ha-icon
                    class="m3e-collapsible-chevron ${collapsed ? '' : 'is-open'}"
                    icon="mdi:chevron-down"
                  ></ha-icon>
                </button>
              `
            : nothing}
        </div>

        ${hasCareRows
          ? html`
              <div class="m3e-collapsible plant-care-collapsible ${collapsed ? '' : 'is-open'}">
                <div class="m3e-collapsible-inner">
                  <div class="care-stack">
                    ${entry.tasks.map((t) => this._renderCareRow(t, isIt))}
                  </div>
                </div>
              </div>
            `
          : nothing}
      </div>
    `;
  }

  protected render() {
    if (!this._config) return nothing;
    const isIt = getLocale(this.hass) === 'it';
    const isMulti = this._isMultiMode();
    const { entries, allLater, allCompleted, areas } = this._resolveEntries(isIt);

    const visibleEntries =
      isMulti && this._areaFilter
        ? entries.filter((e) => e.areaName === this._areaFilter)
        : entries;

    const overdueCount = visibleEntries.filter((e) => e.status === 'overdue').length;
    const dueWaterings = visibleEntries.flatMap((e) =>
      e.tasks.filter((t) => t.kind === 'water' && (t.state === 'overdue' || t.state === 'today')),
    );

    const cardTitle = this._config.title?.trim() || (isIt ? 'Piante' : 'Plants');
    const plantCountLabel =
      visibleEntries.length === 1
        ? isIt
          ? '1 pianta'
          : '1 plant'
        : isIt
          ? `${visibleEntries.length} piante`
          : `${visibleEntries.length} plants`;

    const activePopupId = this._popupEntityId || entries[0]?.entityId || resolvePrimaryPlantEntityId(this._config);
    const activePopupOverrides = activePopupId ? this._overridesForPlant(activePopupId) : undefined;
    const activePopupEntry = entries.find((e) => e.entityId === activePopupId);

    return html`
      <div class="plant-card-shell ${isMulti ? 'is-multi' : 'is-single'}">
        <ha-card class="plant-glance-card">
          ${isMulti
            ? html`
                <div class="multi-head">
                  <div class="multi-head-left">
                    <h2 class="multi-title">${cardTitle}</h2>
                    <div class="multi-summary">
                      ${plantCountLabel}${overdueCount > 0
                        ? html` · <span class="is-err">${overdueCount} ${isIt ? 'in ritardo' : 'overdue'}</span>`
                        : nothing}
                    </div>
                  </div>
                  ${dueWaterings.length >= 2
                    ? html`
                        <button
                          type="button"
                          class="batch-btn"
                          @pointerdown=${m3ePress}
                          @click=${() => this._onWaterAllClick(dueWaterings, isIt)}
                        >
                          <ha-icon icon="mdi:water"></ha-icon>
                          <span>
                            ${isIt
                              ? `Annaffia tutte (${dueWaterings.length})`
                              : `Water all (${dueWaterings.length})`}
                          </span>
                        </button>
                      `
                    : nothing}
                </div>

                ${this._config.show_filters !== false && areas.length >= 2
                  ? html`
                      <div class="m3e-chips-row plant-filter-chips" role="group" aria-label=${isIt ? 'Filtra per area' : 'Filter by area'}>
                        ${areas.map((area) => {
                          const selected = this._areaFilter === area;
                          return html`
                            <button
                              type="button"
                              class="m3e-filter-chip ${selected ? 'selected' : ''}"
                              aria-pressed=${String(selected)}
                              @pointerdown=${m3ePress}
                              @click=${() => {
                                this._areaFilter = selected ? null : area;
                              }}
                            >
                              <span class="m3e-chip-check-wrap ${selected ? 'is-shown' : ''}">
                                <ha-icon class="m3e-chip-icon" icon="mdi:check"></ha-icon>
                              </span>
                              <span>${area}</span>
                            </button>
                          `;
                        })}
                      </div>
                    `
                  : nothing}

                ${visibleEntries.length === 0
                  ? html`
                      <div class="empty-state">
                        <ha-icon icon="mdi:check-circle-outline"></ha-icon>
                        <span>
                          ${isIt
                            ? `Tutte le piante sono a posto nei prossimi ${this._config.days ?? 7} giorni`
                            : `All plants are all set for the next ${this._config.days ?? 7} days`}
                        </span>
                      </div>
                    `
                  : html`
                      <div class="plants-grid">
                        ${visibleEntries.map((entry) => this._renderPlantBlock(entry, true, isIt))}
                      </div>
                    `}

                ${allLater.length > 0 || allCompleted.length > 0
                  ? html`
                      <div class="card-footers">
                        ${allLater.length > 0
                          ? html`
                              <div class="footer-section">
                                <button
                                  type="button"
                                  class="footer-toggle"
                                  aria-expanded=${String(this._showLater)}
                                  @pointerdown=${m3ePress}
                                  @click=${() => {
                                    this._showLater = !this._showLater;
                                  }}
                                >
                                  <span class="footer-toggle-label">
                                    ${isIt
                                      ? `${allLater.length} altre più avanti`
                                      : `${allLater.length} more upcoming`}
                                  </span>
                                  <strong class="footer-toggle-action">
                                    ${this._showLater ? (isIt ? 'Nascondi' : 'Hide') : isIt ? 'Mostra' : 'Show'}
                                  </strong>
                                </button>
                                <div class="m3e-collapsible footer-collapsible ${this._showLater ? 'is-open' : ''}">
                                  <div class="m3e-collapsible-inner">
                                    <div class="care-stack">
                                      ${allLater.map((t) => this._renderCareRow(t, isIt))}
                                    </div>
                                  </div>
                                </div>
                              </div>
                            `
                          : nothing}

                        ${allCompleted.length > 0
                          ? html`
                              <div class="footer-section">
                                <button
                                  type="button"
                                  class="footer-toggle"
                                  aria-expanded=${String(this._showCompleted)}
                                  @pointerdown=${m3ePress}
                                  @click=${() => {
                                    this._showCompleted = !this._showCompleted;
                                  }}
                                >
                                  <span class="footer-toggle-label">
                                    ${isIt
                                      ? `Completate oggi (${allCompleted.length})`
                                      : `Completed today (${allCompleted.length})`}
                                  </span>
                                  <strong class="footer-toggle-action">
                                    ${this._showCompleted ? (isIt ? 'Nascondi' : 'Hide') : isIt ? 'Mostra' : 'Show'}
                                  </strong>
                                </button>
                                <div class="m3e-collapsible footer-collapsible ${this._showCompleted ? 'is-open' : ''}">
                                  <div class="m3e-collapsible-inner">
                                    <div class="care-stack">
                                      ${allCompleted.map(
                                        (t) => html`
                                          <div class="care-row is-completed">
                                            <div class="care-row-main">
                                              <ha-icon class="care-ico" icon="mdi:check"></ha-icon>
                                              <div class="care-text">
                                                <span class="care-label">${t.plantName} · ${t.label}</span>
                                                <span class="care-due">${t.dueText}</span>
                                              </div>
                                              <button
                                                type="button"
                                                class="done-btn is-tonal"
                                                @click=${() => void this._executeTaskUndo(t)}
                                              >
                                                ${isIt ? 'Annulla' : 'Undo'}
                                              </button>
                                            </div>
                                          </div>
                                        `,
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </div>
                            `
                          : nothing}
                      </div>
                    `
                  : nothing}
              `
            : entries.length > 0
              ? this._renderPlantBlock(entries[0], false, isIt)
              : html`
                  <div class="empty-state">
                    <ha-icon icon="mdi:sprout-outline"></ha-icon>
                    <span>${isIt ? 'Nessuna pianta configurata' : 'No plant configured'}</span>
                  </div>
                `}
        </ha-card>
      </div>

      ${activePopupOverrides
        ? html`
            <m3e-plant-popup
              .hass=${this.hass}
              .plantConfig=${activePopupOverrides}
              .titleText=${activePopupEntry?.name ?? ''}
              .showHistory=${this._config.show_history !== false}
              .headerConfig=${this._config.header}
              .fullscreen=${Boolean(this._config.popup_fullscreen)}
            ></m3e-plant-popup>
          `
        : nothing}

      <m3e-confirm-dialog
        .open=${Boolean(this._confirmState)}
        .dialogTitle=${this._confirmState?.title ?? ''}
        .message=${this._confirmState?.message ?? ''}
        .confirmLabel=${this._confirmState?.confirmLabel ?? (isIt ? 'Conferma' : 'Confirm')}
        .cancelLabel=${isIt ? 'Annulla' : 'Cancel'}
        icon="mdi:water-check-outline"
        @m3e-confirm=${() => {
          const fn = this._confirmState?.onConfirm;
          this._confirmState = null;
          if (fn) void fn();
        }}
        @m3e-cancel=${() => {
          this._confirmState = null;
        }}
      ></m3e-confirm-dialog>
    `;
  }

  static styles = [
    m3eBaseStyles,
    m3eCollapsibleStyles,
    css`
      :host {
        display: block;
        width: 100%;
      }

      .plant-card-shell {
        width: 100%;
        container-type: inline-size;
      }

      .plant-glance-card {
        position: relative;
        width: 100%;
        padding: 16px;
        border-radius: var(--m3e-card-border-radius, var(--ha-card-border-radius, 28px));
        display: flex;
        flex-direction: column;
        gap: 12px;
        overflow: hidden;
        box-sizing: border-box;
      }

      /* Multi-plant header */
      .multi-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 2px 2px 0;
      }

      .multi-head-left {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
      }

      .multi-title {
        margin: 0;
        font-size: 19px;
        font-weight: 600;
        line-height: 23px;
        letter-spacing: -0.015em;
      }

      .multi-summary {
        font-size: 12.5px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface-variant);
        font-variant-numeric: tabular-nums;
      }

      .multi-summary .is-err {
        color: var(--md-sys-color-error);
        font-weight: 600;
      }

      .batch-btn {
        position: relative;
        overflow: hidden;
        appearance: none;
        border: 0;
        height: 32px;
        padding: 0 13px;
        border-radius: 9999px;
        background: var(--md-sys-color-primary-container);
        color: var(--md-sys-color-on-primary-container);
        font: inherit;
        font-size: 12px;
        font-weight: 600;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        cursor: pointer;
        white-space: nowrap;
        flex-shrink: 0;
        --mdc-icon-size: 15px;
      }

      /* Area filter chips (uses native .m3e-chips-row + .m3e-filter-chip from m3eBaseStyles) */
      .plant-filter-chips {
        flex-wrap: nowrap;
        overflow-x: auto;
        scrollbar-width: none;
      }

      .plant-filter-chips::-webkit-scrollbar {
        display: none;
      }

      .plant-filter-chips .m3e-filter-chip {
        flex-shrink: 0;
      }

      /* Responsive Grid: 1 col mobile, 2 cols >= 620px */
      .plants-grid {
        display: grid;
        grid-template-columns: 1fr;
        gap: 10px;
      }

      @container (min-width: 620px) {
        .plants-grid {
          grid-template-columns: repeat(2, minmax(0, 1fr));
          align-items: start;
        }
      }

      /* Plant Sub-Card */
      .plant-block {
        display: flex;
        flex-direction: column;
        padding: 12px;
        border-radius: 22px;
        background: var(--md-sys-color-surface-container);
        min-width: 0;
        overflow: hidden;
      }

      .plant-care-collapsible .care-stack {
        padding-top: 10px;
      }

      .plant-card-shell.is-single .plant-block {
        padding: 0;
        border-radius: 0;
        background: transparent;
      }

      .plant-block.is-offline {
        opacity: 0.65;
      }

      .pg-top {
        display: flex;
        align-items: center;
        gap: 11px;
        min-width: 0;
        cursor: pointer;
      }

      .pg-avatar {
        flex: 0 0 42px;
        width: 42px;
        height: 42px;
        border-radius: 14px;
        overflow: hidden;
        display: grid;
        place-items: center;
        background: var(--md-sys-color-secondary-container);
        color: var(--md-sys-color-on-secondary-container);
        --mdc-icon-size: 22px;
      }

      .pg-avatar.is-problem {
        background: var(--md-sys-color-error-container);
        color: var(--md-sys-color-on-error-container);
      }

      .pg-avatar img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }

      .pg-meta {
        flex: 1 1 auto;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 1px;
      }

      .pg-title-row {
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
      }

      .pg-title {
        font-size: 16px;
        font-weight: 600;
        line-height: 20px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .pg-area {
        font-size: 11px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface-variant);
        padding: 1px 7px;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-high);
        flex-shrink: 0;
      }

      .pg-sub {
        font-size: 12.5px;
        font-weight: 500;
        line-height: 16px;
        color: var(--md-sys-color-on-surface-variant);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .pg-sub.is-problem {
        color: var(--md-sys-color-error);
      }

      .pg-sub.is-snoozed {
        color: var(--md-sys-color-tertiary);
      }

      .pg-right-badge {
        flex: 0 0 auto;
        font-size: 11.5px;
        font-weight: 600;
        padding: 4px 9px;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-high);
        color: var(--md-sys-color-on-surface-variant);
        white-space: nowrap;
      }

      .pg-right-badge.is-overdue {
        background: var(--md-sys-color-error-container);
        color: var(--md-sys-color-on-error-container);
      }

      .pg-expand-btn {
        flex: 0 0 32px;
        width: 32px;
        height: 32px;
        border: 0;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-high);
        color: var(--md-sys-color-on-surface);
        display: grid;
        place-items: center;
        cursor: pointer;
        --mdc-icon-size: 18px;
      }

      .pg-expand-btn ha-icon {
        transition: transform var(--m3e-spring-spatial-default);
      }

      .pg-expand-btn.is-expanded ha-icon {
        transform: rotate(180deg);
      }

      /* Segmented Care Rows */
      .care-stack {
        display: flex;
        flex-direction: column;
        gap: 3px;
      }

      .care-row {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 8px 10px 8px 11px;
        border-radius: 6px;
        background: var(--md-sys-color-surface-container-high);
        color: var(--md-sys-color-on-surface);
        min-width: 0;
      }

      .care-row:first-child {
        border-top-left-radius: 15px;
        border-top-right-radius: 15px;
      }

      .care-row:last-child {
        border-bottom-left-radius: 15px;
        border-bottom-right-radius: 15px;
      }

      .care-row.is-overdue,
      .care-row.is-snoozed {
        background: var(--md-sys-color-surface-container-high);
      }

      .care-row.is-completed {
        opacity: 0.72;
      }

      .care-row-main {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
      }

      .care-ico {
        flex: 0 0 auto;
        --mdc-icon-size: 17px;
        color: var(--md-sys-color-primary);
      }

      .care-row.is-overdue .care-ico {
        color: var(--md-sys-color-error);
      }

      .care-row.is-snoozed .care-ico {
        color: var(--md-sys-color-tertiary);
      }

      .care-text {
        flex: 1 1 auto;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 1px;
      }

      .care-line1 {
        display: flex;
        align-items: center;
        gap: 5px;
        min-width: 0;
      }

      .care-label {
        font-size: 13.5px;
        font-weight: 500;
        line-height: 18px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .sensor-pill {
        font-size: 10px;
        font-weight: 600;
        padding: 1px 6px;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-highest);
        color: var(--md-sys-color-on-surface-variant);
        flex-shrink: 0;
      }

      .care-due {
        font-size: 12px;
        font-weight: 500;
        line-height: 16px;
        color: var(--md-sys-color-on-surface-variant);
        font-variant-numeric: tabular-nums;
      }

      .care-due.is-overdue {
        color: var(--md-sys-color-error);
        font-weight: 600;
      }

      .care-due.is-forecast {
        font-style: italic;
      }

      .care-due.is-snoozed {
        color: var(--md-sys-color-tertiary);
        font-weight: 600;
      }

      .care-actions {
        flex: 0 0 auto;
        display: flex;
        align-items: center;
        gap: 3px;
      }

      .snooze-btn {
        position: relative;
        overflow: hidden;
        appearance: none;
        border: 0;
        width: 28px;
        height: 28px;
        border-radius: 50%;
        background: transparent;
        color: var(--md-sys-color-on-surface-variant);
        display: grid;
        place-items: center;
        cursor: pointer;
        --mdc-icon-size: 16px;
      }

      .snooze-btn.is-open {
        background: var(--md-sys-color-surface-container-highest);
        color: var(--md-sys-color-on-surface);
      }

      .done-btn {
        position: relative;
        overflow: hidden;
        appearance: none;
        border: 0;
        height: 28px;
        padding: 0 10px;
        border-radius: 9999px;
        font: inherit;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        white-space: nowrap;
      }

      .done-btn.is-filled {
        background: var(--md-sys-color-primary);
        color: var(--md-sys-color-on-primary);
      }

      .care-row.is-overdue .done-btn.is-filled {
        background: var(--md-sys-color-error);
        color: var(--md-sys-color-on-error);
      }

      .done-btn.is-tonal {
        background: var(--md-sys-color-surface-container-highest);
        color: var(--md-sys-color-on-surface);
      }

      /* Inline Snooze Micro-Bar */
      .snooze-bar {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 6px;
        padding-top: 8px;
        border-top: 1px solid color-mix(in srgb, var(--md-sys-color-outline-variant) 50%, transparent);
      }

      .snooze-chip {
        appearance: none;
        border: 0;
        height: 26px;
        padding: 0 9px;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-highest);
        color: var(--md-sys-color-on-surface);
        font: inherit;
        font-size: 11.5px;
        font-weight: 500;
        cursor: pointer;
      }

      .snooze-chip.is-skip {
        background: var(--md-sys-color-tertiary-container);
        color: var(--md-sys-color-on-tertiary-container);
      }

      .snooze-date {
        appearance: none;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        height: 26px;
        padding: 0 8px;
        border-radius: 8px;
        border: 1px solid var(--md-sys-color-outline-variant);
        background: var(--md-sys-color-surface);
        color: var(--md-sys-color-on-surface);
        font: inherit;
        font-size: 11px;
        font-variant-numeric: tabular-nums;
        cursor: pointer;
        --mdc-icon-size: 13px;
      }

      /* Footers & Empty State */
      .card-footers {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .footer-section {
        display: flex;
        flex-direction: column;
      }

      .footer-collapsible .care-stack {
        padding-top: 6px;
      }

      .footer-toggle {
        position: relative;
        overflow: hidden;
        appearance: none;
        border: 0;
        width: 100%;
        padding: 8px 12px;
        border-radius: 14px;
        background: var(--md-sys-color-surface-container);
        color: var(--md-sys-color-on-surface-variant);
        font: inherit;
        font-size: 12.5px;
        font-weight: 500;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        cursor: pointer;
      }

      .footer-toggle-label {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        text-align: left;
      }

      .footer-toggle strong,
      .footer-toggle-action {
        flex: 0 0 auto;
        color: var(--md-sys-color-primary);
        font-weight: 600;
        white-space: nowrap;
      }

      .empty-state {
        min-height: 64px;
        padding: 14px 16px;
        border-radius: 18px;
        background: var(--md-sys-color-surface-container);
        color: var(--md-sys-color-on-surface-variant);
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 10px;
        font-size: 13.5px;
        font-weight: 500;
        --mdc-icon-size: 20px;
      }

      .empty-state ha-icon {
        color: var(--md-sys-color-primary);
      }

      @media (max-width: 420px) {
        .plant-glance-card {
          padding: 12px;
        }
        .plant-block {
          padding: 10px;
        }
        .care-row {
          padding: 8px 8px 8px 10px;
        }
        .care-row-main {
          gap: 6px;
        }
        .care-label {
          font-size: 13px;
        }
        .done-btn {
          padding: 0 9px;
          font-size: 11.5px;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-plant-card': M3EPlantCard;
  }
}
