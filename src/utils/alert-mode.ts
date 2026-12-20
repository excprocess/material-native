import type { HomeAssistant } from '../types/home-assistant';

export type M3eAlertOperator = '==' | '!=' | '>' | '>=' | '<' | '<=';
export type M3eAlertTone = 'error' | 'tertiary' | 'primary' | 'secondary';

export interface M3eAlertModeConfig {
  enabled?: boolean;
  /** Optional entity override; defaults to card's primary entity */
  entity?: string;
  /** Default '==' */
  operator?: M3eAlertOperator;
  /** Target state (or comma-separated states for == / !=) or numeric threshold */
  value?: string | number;
  /** M3 tonal role; default 'error' */
  tone?: M3eAlertTone;
  /** Enable GPU-friendly breathing pulse overlay; default false */
  pulse?: boolean;
}

const NUMERIC_OPERATORS = new Set<M3eAlertOperator>(['>', '>=', '<', '<=']);

/** Evaluates whether the configured alert condition is currently active. */
export function isAlertActive(
  hass: HomeAssistant | undefined,
  primaryEntityId: string | undefined,
  alertConfig: M3eAlertModeConfig | undefined,
): boolean {
  if (!hass || !alertConfig?.enabled) return false;
  const rawTarget = alertConfig.value;
  if (rawTarget === undefined || rawTarget === null || String(rawTarget).trim() === '') {
    return false;
  }

  const targetEntityId = alertConfig.entity?.trim() || primaryEntityId?.trim();
  if (!targetEntityId) return false;
  const stateObj = hass.states?.[targetEntityId];
  if (!stateObj) return false;

  const rawState = String(stateObj.state ?? '').trim();
  const stateLower = rawState.toLowerCase();
  if (!rawState || stateLower === 'unavailable' || stateLower === 'unknown') {
    return false;
  }

  const operator: M3eAlertOperator = alertConfig.operator ?? '==';

  if (NUMERIC_OPERATORS.has(operator)) {
    const stateNum = Number(rawState);
    const targetNum = Number(String(rawTarget).trim());
    if (!Number.isFinite(stateNum) || !Number.isFinite(targetNum)) return false;
    switch (operator) {
      case '>':
        return stateNum > targetNum;
      case '>=':
        return stateNum >= targetNum;
      case '<':
        return stateNum < targetNum;
      case '<=':
        return stateNum <= targetNum;
    }
  }

  const targets = String(rawTarget)
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (targets.length === 0) return false;

  const matches = targets.includes(stateLower);
  return operator === '!=' ? !matches : matches;
}

/** Resolves CSS class names for an active alert tonal role (+ optional pulse). */
export function getAlertClasses(
  active: boolean,
  alertConfig: M3eAlertModeConfig | undefined,
): string {
  if (!active || !alertConfig) return '';
  const tone: M3eAlertTone =
    alertConfig.tone === 'tertiary' ||
    alertConfig.tone === 'primary' ||
    alertConfig.tone === 'secondary'
      ? alertConfig.tone
      : 'error';
  return `m3e-alert-active m3e-alert-tone-${tone}${alertConfig.pulse ? ' m3e-alert-pulse' : ''}`;
}
