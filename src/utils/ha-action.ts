import type { HomeAssistant } from '../types/home-assistant';
import type {
  M3ECardInternalAction,
  M3EHeaderActionConfig,
  M3EHeaderSubActionDetail,
  M3EHeaderSubActionType,
} from '../types/popup-header';
import { executeNavigationTarget } from './navigation';
import { openM3EHistoryOverlay } from '../components/m3e-multistate-popup';
import type { M3EHistoryStyle } from './history-style';

const HEADER_SUB_ACTIONS = new Set<string>([
  'm3e-history',
  'm3e-device-selectors',
  'm3e-entity-popup',
  'm3e-remote',
  'm3e-cast',
]);

export const DEFAULT_ACTIVE_STATES: readonly string[] = [
  'on',
  'playing',
  'open',
  'home',
  'heat',
  'cool',
  'auto',
];

function extractTargetEntity(rawAction?: Record<string, unknown> | M3ECardInternalAction): string | undefined {
  if (!rawAction || typeof rawAction !== 'object') return undefined;
  const actionObj = rawAction as Record<string, unknown>;
  if (typeof actionObj.entity === 'string' && actionObj.entity.trim()) {
    return actionObj.entity.trim();
  }
  const target = actionObj.target as Record<string, unknown> | undefined;
  if (target) {
    if (typeof target.entity_id === 'string' && target.entity_id.trim()) {
      return target.entity_id.trim();
    }
    if (Array.isArray(target.entity_id) && typeof target.entity_id[0] === 'string') {
      return target.entity_id[0];
    }
  }
  const data = (actionObj.data ?? actionObj.service_data) as Record<string, unknown> | undefined;
  if (data) {
    if (typeof data.entity_id === 'string' && data.entity_id.trim()) {
      return data.entity_id.trim();
    }
    if (Array.isArray(data.entity_id) && typeof data.entity_id[0] === 'string') {
      return data.entity_id[0];
    }
  }
  return undefined;
}

export function resolveHeaderActionEntity(
  action: M3EHeaderActionConfig,
  fallbackEntityId?: string,
): string | undefined {
  if (action.state_entity && action.state_entity.trim()) return action.state_entity.trim();
  return extractTargetEntity(action.tap_action) ?? fallbackEntityId;
}

export function isHeaderActionActive(
  hass: HomeAssistant | undefined,
  action: M3EHeaderActionConfig,
  fallbackEntityId?: string,
): boolean {
  const entityId = resolveHeaderActionEntity(action, fallbackEntityId);
  if (!entityId || !hass) return false;
  const stateObj = hass.states[entityId];
  if (!stateObj) return false;
  const current = String(stateObj.state ?? '').toLowerCase();
  if (action.active_states?.length) {
    return action.active_states.map((s) => s.toLowerCase()).includes(current);
  }
  const domain = entityId.split('.')[0];
  if (domain === 'climate') {
    return current !== 'off' && current !== 'unavailable' && current !== 'unknown';
  }
  if (domain === 'media_player') {
    return current !== 'off' && current !== 'standby' && current !== 'unavailable' && current !== 'unknown';
  }
  if (domain === 'vacuum') {
    return current !== 'docked' && current !== 'idle' && current !== 'off' && current !== 'unavailable' && current !== 'unknown';
  }
  return DEFAULT_ACTIVE_STATES.includes(current);
}

export function executeHeaderAction(
  host: HTMLElement,
  hass: HomeAssistant | undefined,
  rawAction: Record<string, unknown> | M3ECardInternalAction | undefined,
  fallbackEntityId?: string,
): void {
  if (!rawAction || typeof rawAction !== 'object') return;
  const actionObj = rawAction as Record<string, unknown>;
  const type = typeof actionObj.action === 'string' ? actionObj.action : 'none';

  if (type === 'none') return;

  if (type === 'card-action') {
    const cardAction = typeof actionObj.card_action === 'string' ? actionObj.card_action : '';
    if (!cardAction) return;
    host.dispatchEvent(
      new CustomEvent<{ action: string }>('m3e-header-card-action', {
        detail: { action: cardAction },
        bubbles: true,
        composed: true,
      }),
    );
    return;
  }

  if (type === 'toggle') {
    const entityId = extractTargetEntity(rawAction) ?? fallbackEntityId;
    if (!entityId || !hass) return;
    hass.callService('homeassistant', 'toggle', { entity_id: entityId });
    return;
  }

  if (HEADER_SUB_ACTIONS.has(type)) {
    const entityId = extractTargetEntity(rawAction) ?? fallbackEntityId;
    if (!entityId) return;
    const rawStyle = typeof actionObj.history_style === 'string' ? actionObj.history_style : 'auto';
    const detail: M3EHeaderSubActionDetail = {
      action: type as M3EHeaderSubActionType,
      entityId,
      hass,
      ...(type === 'm3e-history' ? { historyStyle: rawStyle as M3EHistoryStyle } : {}),
    };
    const ev = new CustomEvent<M3EHeaderSubActionDetail>('m3e-header-sub-action', {
      detail,
      bubbles: true,
      composed: true,
      cancelable: true,
    });
    host.dispatchEvent(ev);
    if (!ev.defaultPrevented && type === 'm3e-history') {
      openM3EHistoryOverlay(hass, entityId);
    }
    return;
  }

  if (type === 'more-info') {
    const entityId = extractTargetEntity(rawAction) ?? fallbackEntityId;
    if (!entityId) return;
    const detail: Record<string, unknown> = { entityId };
    if (typeof actionObj.view === 'string' && actionObj.view) {
      detail.view = actionObj.view;
    }
    host.dispatchEvent(
      new CustomEvent('hass-more-info', {
        detail,
        bubbles: true,
        composed: true,
      }),
    );
    return;
  }

  if (type === 'navigate') {
    const path = typeof actionObj.navigation_path === 'string' ? actionObj.navigation_path : '';
    if (!path) return;
    executeNavigationTarget(host, hass, path);
    return;
  }

  if (type === 'url') {
    const urlPath = typeof actionObj.url_path === 'string' ? actionObj.url_path : '';
    if (!urlPath) return;
    window.open(urlPath, '_blank', 'noopener,noreferrer');
    return;
  }

  if (type === 'perform-action' || type === 'call-service') {
    const serviceStr =
      (typeof actionObj.perform_action === 'string' && actionObj.perform_action) ||
      (typeof actionObj.service === 'string' && actionObj.service) ||
      '';
    if (!serviceStr.includes('.') || !hass) return;
    const [domain, service] = serviceStr.split('.', 2);
    const serviceData: Record<string, unknown> = {
      ...((actionObj.data ?? actionObj.service_data ?? {}) as Record<string, unknown>),
    };
    const target = actionObj.target as Record<string, unknown> | undefined;
    if (target) {
      if (target.entity_id !== undefined && serviceData.entity_id === undefined) {
        serviceData.entity_id = target.entity_id;
      }
      if (target.device_id !== undefined && serviceData.device_id === undefined) {
        serviceData.device_id = target.device_id;
      }
      if (target.area_id !== undefined && serviceData.area_id === undefined) {
        serviceData.area_id = target.area_id;
      }
    }
    hass.callService(domain, service, serviceData);
    return;
  }

  if (type === 'assist') {
    host.dispatchEvent(
      new CustomEvent('show-dialog', {
        bubbles: true,
        composed: true,
        detail: {
          dialogTag: 'dialog-voice-command',
          dialogImport: () => Promise.resolve(),
          dialogParams: {
            pipeline_id:
              typeof actionObj.pipeline_id === 'string' ? actionObj.pipeline_id : undefined,
            start_listening: Boolean(actionObj.start_listening),
          },
        },
      }),
    );
  }
}
