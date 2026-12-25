import type { ReactiveController, ReactiveControllerHost } from 'lit';
import type { HassEntity, HomeAssistant } from '../types/home-assistant';
import type { M3eBadgePlacement, M3eBadgeTone, M3eBadgeVariant } from '../components/m3e-badge';

export type M3eBadgeMode = 'none' | 'zone_icon' | 'dot' | 'attribute' | 'template';
export type M3eBadgeOperator =
  | 'always'
  | 'equals'
  | 'not_equals'
  | 'above'
  | 'below'
  | 'contains'
  | 'not_empty';

export interface M3eBadgeCondition {
  entity?: string;
  attribute?: string;
  operator: M3eBadgeOperator;
  value?: string | number;
}

export interface M3eBadgeRule {
  condition: M3eBadgeCondition;
  variant?: M3eBadgeVariant;
  tone?: M3eBadgeTone;
  icon?: string;
  text?: string;
}

export interface M3eBadgeConfig {
  mode: M3eBadgeMode;
  placement?: M3eBadgePlacement;
  tone?: M3eBadgeTone;
  cutout?: boolean;
  // zone_icon (People Glance)
  show_when_away?: boolean;
  away_icon?: string;
  zone_tones?: Record<string, M3eBadgeTone>;
  // dot / attribute
  entity?: string;
  attribute?: string;
  prefix?: string;
  suffix?: string;
  max_count?: number;
  condition?: M3eBadgeCondition;
  rules?: M3eBadgeRule[];
  // template (At a Glance Strip / generic)
  template?: string;
  template_as_dot?: boolean;
}

export interface M3eBadgeResolved {
  visible: boolean;
  variant: M3eBadgeVariant;
  placement: M3eBadgePlacement;
  tone: M3eBadgeTone;
  cutout: boolean;
  text: string;
  icon: string;
  label: string;
}

const EMPTY_BADGE: M3eBadgeResolved = {
  visible: false,
  variant: 'dot',
  placement: 'top-right',
  tone: 'error',
  cutout: false,
  text: '',
  icon: '',
  label: '',
};

function readEntityValue(
  hass: HomeAssistant | undefined,
  entityId: string | undefined,
  attribute?: string,
): unknown {
  if (!hass || !entityId) return undefined;
  const ent: HassEntity | undefined = hass.states?.[entityId];
  if (!ent) return undefined;
  if (attribute && attribute.trim()) {
    return ent.attributes?.[attribute.trim()];
  }
  return ent.state;
}

function isUnavailableValue(raw: unknown): boolean {
  if (raw === undefined || raw === null) return true;
  const s = String(raw).trim().toLowerCase();
  return s === '' || s === 'unavailable' || s === 'unknown' || s === 'none';
}

export function evaluateBadgeCondition(
  hass: HomeAssistant | undefined,
  condition: M3eBadgeCondition | undefined,
  defaultEntityId?: string,
): boolean {
  if (!condition) return true;
  const op = condition.operator ?? 'always';
  if (op === 'always') return true;

  const targetEntity = condition.entity?.trim() || defaultEntityId;
  const raw = readEntityValue(hass, targetEntity, condition.attribute);

  if (op === 'not_empty') {
    return !isUnavailableValue(raw);
  }

  if (op === 'above' || op === 'below') {
    if (isUnavailableValue(raw)) return false;
    const num = Number(raw);
    const cmp = Number(condition.value);
    if (!Number.isFinite(num) || !Number.isFinite(cmp)) return false;
    return op === 'above' ? num > cmp : num < cmp;
  }

  const rawStr = raw === undefined || raw === null ? '' : String(raw).trim().toLowerCase();
  const cmpStr = condition.value === undefined || condition.value === null
    ? ''
    : String(condition.value).trim().toLowerCase();

  if (op === 'equals') return rawStr === cmpStr;
  if (op === 'not_equals') return !isUnavailableValue(raw) && rawStr !== cmpStr;
  if (op === 'contains') return cmpStr.length > 0 && rawStr.includes(cmpStr);
  return false;
}

function slugifyZone(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function resolveZoneIconBadge(
  hass: HomeAssistant | undefined,
  cfg: M3eBadgeConfig,
  defaultEntityId: string | undefined,
  defaultPlacement: M3eBadgePlacement,
): M3eBadgeResolved {
  const entId = cfg.entity?.trim() || defaultEntityId;
  const ent = entId ? hass?.states?.[entId] : undefined;
  if (!ent) return { ...EMPTY_BADGE, placement: cfg.placement ?? defaultPlacement };

  const stateRaw = String(ent.state ?? '').trim();
  const stateLow = stateRaw.toLowerCase();
  if (!stateRaw || stateLow === 'unavailable' || stateLow === 'unknown') {
    return { ...EMPTY_BADGE, placement: cfg.placement ?? defaultPlacement };
  }

  const placement = cfg.placement ?? defaultPlacement;
  const cutout = cfg.cutout !== false;
  const zoneTones = cfg.zone_tones ?? {};

  if (stateLow === 'home') {
    const homeZone = hass?.states?.['zone.home'];
    const icon = (homeZone?.attributes?.icon as string | undefined) || 'mdi:home';
    const tone = zoneTones['home'] ?? zoneTones['zone.home'] ?? cfg.tone ?? 'primary';
    return { visible: true, variant: 'icon', placement, tone, cutout, text: '', icon, label: 'Home' };
  }

  if (stateLow === 'not_home') {
    if (cfg.show_when_away === false) {
      return { ...EMPTY_BADGE, placement };
    }
    const icon = cfg.away_icon?.trim() || 'mdi:map-marker-off-outline';
    const tone = zoneTones['not_home'] ?? 'surface';
    return { visible: true, variant: 'icon', placement, tone, cutout, text: '', icon, label: 'Away' };
  }

  // Match any zone.* by friendly_name (case-insensitive) or normalized slug
  const states = hass?.states ?? {};
  const targetSlug = slugifyZone(stateRaw);
  let matchedZone: HassEntity | undefined;
  for (const [id, st] of Object.entries(states)) {
    if (!id.startsWith('zone.')) continue;
    const fn = String(st.attributes?.friendly_name ?? '').trim().toLowerCase();
    const zoneSlug = id.slice(5).toLowerCase();
    if (fn === stateLow || zoneSlug === targetSlug) {
      matchedZone = st;
      break;
    }
  }

  const icon = (matchedZone?.attributes?.icon as string | undefined) || 'mdi:map-marker';
  const tone =
    zoneTones[stateLow] ??
    (matchedZone ? zoneTones[matchedZone.entity_id] : undefined) ??
    cfg.tone ??
    'tertiary';

  return {
    visible: true,
    variant: 'icon',
    placement,
    tone,
    cutout,
    text: '',
    icon,
    label: stateRaw,
  };
}

function formatAttributeText(raw: unknown, cfg: M3eBadgeConfig): string {
  if (isUnavailableValue(raw)) return '';
  let body: string;
  if (typeof cfg.max_count === 'number' && Number.isFinite(cfg.max_count) && cfg.max_count > 0) {
    const num = Number(raw);
    if (Number.isFinite(num) && Number.isInteger(num) && num > cfg.max_count) {
      body = `${cfg.max_count}+`;
    } else {
      body = String(raw).trim();
    }
  } else {
    body = String(raw).trim();
  }
  const prefix = cfg.prefix ?? '';
  const suffix = cfg.suffix ?? '';
  return `${prefix}${body}${suffix}`;
}

export function evaluateBadgeConfig(params: {
  hass?: HomeAssistant;
  config?: M3eBadgeConfig;
  defaultEntityId?: string;
  defaultPlacement?: M3eBadgePlacement;
  defaultCutout?: boolean;
  templateResult?: string | null;
}): M3eBadgeResolved {
  const {
    hass,
    config,
    defaultEntityId,
    defaultPlacement = 'top-right',
    defaultCutout = false,
    templateResult,
  } = params;

  if (!config || config.mode === 'none') {
    return { ...EMPTY_BADGE, placement: defaultPlacement };
  }

  const placement = config.placement ?? defaultPlacement;
  const cutout = config.cutout ?? defaultCutout;
  const baseTone: M3eBadgeTone = config.tone ?? 'error';

  // 1. Zone icon mode
  if (config.mode === 'zone_icon') {
    return resolveZoneIconBadge(hass, config, defaultEntityId, placement);
  }

  // 2. Template mode (strictly text-only, zero innerHTML)
  if (config.mode === 'template') {
    const raw = templateResult !== undefined && templateResult !== null ? String(templateResult).trim() : '';
    const low = raw.toLowerCase();
    const isEmpty = raw === '' || low === 'none' || low === 'null' || low === 'false';
    if (config.template_as_dot) {
      const truthy = !isEmpty && low !== '0';
      return {
        visible: truthy,
        variant: 'dot',
        placement,
        tone: baseTone,
        cutout,
        text: '',
        icon: '',
        label: '',
      };
    }
    if (isEmpty) {
      return { ...EMPTY_BADGE, placement };
    }
    return {
      visible: true,
      variant: 'text',
      placement,
      tone: baseTone,
      cutout,
      text: raw,
      icon: '',
      label: raw,
    };
  }

  // 3. Rules evaluation (first matching rule wins!)
  const sourceEntity = config.entity?.trim() || defaultEntityId;
  if (Array.isArray(config.rules) && config.rules.length > 0) {
    for (const rule of config.rules) {
      if (evaluateBadgeCondition(hass, rule.condition, sourceEntity)) {
        const variant: M3eBadgeVariant =
          rule.variant ?? (config.mode === 'dot' ? 'dot' : rule.icon ? 'icon' : 'text');
        const tone = rule.tone ?? baseTone;
        let text = rule.text ?? '';
        if (variant === 'text' && !text) {
          const raw = readEntityValue(hass, sourceEntity, config.attribute);
          text = formatAttributeText(raw, config);
        }
        return {
          visible: variant === 'dot' || (variant === 'icon' ? Boolean(rule.icon) : text.length > 0),
          variant,
          placement,
          tone,
          cutout,
          text,
          icon: rule.icon ?? '',
          label: text,
        };
      }
    }
    return { ...EMPTY_BADGE, placement };
  }

  // 4. Single condition (for dot / attribute)
  if (!evaluateBadgeCondition(hass, config.condition, sourceEntity)) {
    return { ...EMPTY_BADGE, placement };
  }

  if (config.mode === 'dot') {
    return {
      visible: true,
      variant: 'dot',
      placement,
      tone: baseTone,
      cutout,
      text: '',
      icon: '',
      label: '',
    };
  }

  // mode === 'attribute'
  const raw = readEntityValue(hass, sourceEntity, config.attribute);
  const text = formatAttributeText(raw, config);
  if (!text) return { ...EMPTY_BADGE, placement };
  return {
    visible: true,
    variant: 'text',
    placement,
    tone: baseTone,
    cutout,
    text,
    icon: '',
    label: text,
  };
}

/** Collects all entity IDs referenced by a badge config so `shouldUpdate()` stays reactive. */
export function collectBadgeWatchedEntities(config?: M3eBadgeConfig): string[] {
  if (!config || config.mode === 'none') return [];
  const ids = new Set<string>();
  if (config.entity?.trim()) ids.add(config.entity.trim());
  if (config.condition?.entity?.trim()) ids.add(config.condition.entity.trim());
  if (Array.isArray(config.rules)) {
    for (const r of config.rules) {
      if (r.condition?.entity?.trim()) ids.add(r.condition.entity.trim());
    }
  }
  return Array.from(ids);
}

interface SubEntry {
  template: string;
  value: string | null;
  unsub: (() => void) | null;
  disposed: boolean;
}

/**
 * Race-safe Lit ReactiveController managing Home Assistant `render_template`
 * WebSocket subscriptions for any number of keyed items in a card.
 */
export class M3eTemplateSubscription implements ReactiveController {
  private readonly _host: ReactiveControllerHost;
  private readonly _entries = new Map<string, SubEntry>();
  private _disconnected = false;

  constructor(host: ReactiveControllerHost) {
    this._host = host;
    host.addController(this);
  }

  public hostConnected(): void {
    this._disconnected = false;
  }

  public hostDisconnected(): void {
    this._disconnected = true;
    this.clear();
  }

  public getResult(key: string): string | null {
    return this._entries.get(key)?.value ?? null;
  }

  public clear(): void {
    for (const entry of this._entries.values()) {
      entry.disposed = true;
      try {
        entry.unsub?.();
      } catch {
        // ignore unsubscribe errors
      }
      entry.unsub = null;
    }
    this._entries.clear();
  }

  /** Sync desired `(key -> template)` map; subscribes only when template string changes. */
  public sync(hass: HomeAssistant | undefined, desired: Map<string, string>): void {
    // Remove keys no longer needed or whose template changed
    for (const [key, entry] of Array.from(this._entries.entries())) {
      const nextTpl = desired.get(key)?.trim() ?? '';
      if (!nextTpl || nextTpl !== entry.template) {
        entry.disposed = true;
        try {
          entry.unsub?.();
        } catch {
          // ignore
        }
        entry.unsub = null;
        this._entries.delete(key);
      }
    }

    const subscribeMessage = hass?.connection?.subscribeMessage;
    if (!subscribeMessage || this._disconnected) return;

    for (const [key, rawTpl] of desired.entries()) {
      const tpl = rawTpl.trim();
      if (!tpl || this._entries.has(key)) continue;

      const entry: SubEntry = {
        template: tpl,
        value: null,
        unsub: null,
        disposed: false,
      };
      this._entries.set(key, entry);

      try {
        const promise = subscribeMessage<{ result?: unknown }>(
          (msg) => {
            if (entry.disposed || this._disconnected) return;
            const nextVal = msg?.result !== undefined && msg?.result !== null ? String(msg.result) : '';
            if (entry.value !== nextVal) {
              entry.value = nextVal;
              this._host.requestUpdate();
            }
          },
          { type: 'render_template', template: tpl },
        );
        Promise.resolve(promise)
          .then((unsub) => {
            if (typeof unsub !== 'function') return;
            if (entry.disposed || this._disconnected) {
              try {
                unsub();
              } catch {
                // ignore
              }
            } else {
              entry.unsub = unsub;
            }
          })
          .catch(() => {
            // Template error or connection closed: degrade silently
          });
      } catch {
        // Ignore synchronous mock/connection errors
      }
    }
  }
}
