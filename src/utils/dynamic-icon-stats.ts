import type { HomeAssistant } from '../types/home-assistant';

export interface MinMaxRange {
  min: number;
  max: number;
}

interface CacheEntry {
  range: MinMaxRange | null;
  at: number;
}

const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const BATCH_DELAY_MS = 50;
export const MAX_HISTORY_DAYS = 30;
export const DEFAULT_HISTORY_DAYS = 7;

export function clampHistoryDays(days?: number): number {
  if (typeof days !== 'number' || !Number.isFinite(days)) return DEFAULT_HISTORY_DAYS;
  return Math.min(MAX_HISTORY_DAYS, Math.max(1, Math.round(days)));
}

/**
 * Expand a narrow statistical [min, max] symmetrically around its center so
 * tiny sensor noise (e.g. 0.2°C) does not make an icon jump from empty to full.
 */
export function applyMinSpan(min: number, max: number, minSpan: number): MinMaxRange {
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  if (hi - lo >= minSpan) return { min: lo, max: hi };
  const center = (lo + hi) / 2;
  const half = minSpan / 2;
  return { min: center - half, max: center + half };
}

interface PendingBatch {
  hass: HomeAssistant;
  days: number;
  entityIds: Set<string>;
  resolvers: Map<string, Array<(r: MinMaxRange | null) => void>>;
  timer: number;
}

class DynamicIconStatsService {
  private _cache = new Map<string, CacheEntry>();
  private _inflight = new Map<string, Promise<MinMaxRange | null>>();
  private _batches = new Map<number, PendingBatch>();

  private _key(entityId: string, days: number): string {
    return `${entityId}::${days}`;
  }

  public getCachedMinMax(entityId: string, days?: number): MinMaxRange | null {
    const d = clampHistoryDays(days);
    const hit = this._cache.get(this._key(entityId, d));
    if (!hit) return null;
    if (Date.now() - hit.at > CACHE_TTL_MS) {
      this._cache.delete(this._key(entityId, d));
      return null;
    }
    return hit.range;
  }

  /**
   * Request long-term Min–Max statistics for an entity using ONLY
   * `recorder/statistics_during_period` with `types: ['min', 'max']` and
   * `days` strictly clamped to 1..30. Batches concurrent calls within 50ms.
   */
  public requestMinMax(
    hass: HomeAssistant | undefined,
    entityId: string,
    days?: number,
  ): Promise<MinMaxRange | null> {
    if (!hass?.callWS || !entityId) return Promise.resolve(null);
    const d = clampHistoryDays(days);
    const key = this._key(entityId, d);

    const hit = this._cache.get(key);
    if (hit && Date.now() - hit.at <= CACHE_TTL_MS) {
      return Promise.resolve(hit.range);
    }

    const existing = this._inflight.get(key);
    if (existing) return existing;

    const promise = new Promise<MinMaxRange | null>((resolve) => {
      let batch = this._batches.get(d);
      if (!batch) {
        batch = {
          hass,
          days: d,
          entityIds: new Set<string>(),
          resolvers: new Map(),
          timer: window.setTimeout(() => void this._flushBatch(d), BATCH_DELAY_MS),
        };
        this._batches.set(d, batch);
      } else {
        batch.hass = hass;
      }
      batch.entityIds.add(entityId);
      const list = batch.resolvers.get(entityId) ?? [];
      list.push(resolve);
      batch.resolvers.set(entityId, list);
    });

    this._inflight.set(key, promise);
    void promise.finally(() => {
      if (this._inflight.get(key) === promise) {
        this._inflight.delete(key);
      }
    });
    return promise;
  }

  private async _flushBatch(days: number): Promise<void> {
    const batch = this._batches.get(days);
    if (!batch) return;
    this._batches.delete(days);

    const ids = Array.from(batch.entityIds);
    const end = new Date();
    const start = new Date(end.getTime() - days * 24 * 60 * 60 * 1000);

    let resultMap: Record<string, Array<{ min?: number | null; max?: number | null }>> = {};
    try {
      const resp = await batch.hass.callWS?.<
        Record<string, Array<{ min?: number | null; max?: number | null }>>
      >({
        type: 'recorder/statistics_during_period',
        start_time: start.toISOString(),
        end_time: end.toISOString(),
        statistic_ids: ids,
        period: 'day',
        types: ['min', 'max'],
      });
      if (resp && typeof resp === 'object') {
        resultMap = resp;
      }
    } catch {
      resultMap = {};
    }

    const now = Date.now();
    for (const entityId of ids) {
      const rows = Array.isArray(resultMap[entityId]) ? resultMap[entityId] : [];
      let minVal = Infinity;
      let maxVal = -Infinity;
      for (const row of rows) {
        if (typeof row?.min === 'number' && Number.isFinite(row.min) && row.min < minVal) {
          minVal = row.min;
        }
        if (typeof row?.max === 'number' && Number.isFinite(row.max) && row.max > maxVal) {
          maxVal = row.max;
        }
      }
      const range: MinMaxRange | null =
        Number.isFinite(minVal) && Number.isFinite(maxVal)
          ? { min: minVal, max: maxVal }
          : null;
      this._cache.set(this._key(entityId, days), { range, at: now });
      const waiters = batch.resolvers.get(entityId) ?? [];
      for (const fn of waiters) fn(range);
    }
  }

  /** Clear cache (used in tests). */
  public clearCache(): void {
    this._cache.clear();
  }
}

export const dynamicIconStats = new DynamicIconStatsService();
