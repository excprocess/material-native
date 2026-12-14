import type { HassEntity } from '../types/home-assistant';

const NON_BOOLEAN_POPUP_TYPES = new Set([
  'power_strip',
  'remote',
  'climate',
  'media',
  'selector',
]);

/**
 * Returns true strictly for toggleable boolean entities (`switch.*` including
 * `outlet`/`switch` device classes, and `input_boolean.*`), excluding read-only
 * `binary_sensor`, specialized domains (`light`, `climate`, `media_player`,
 * `remote`, `select`), and status cards explicitly configured in specialized modes.
 */
export function isToggleableBooleanEntity(
  stateObj?: HassEntity | null,
  popupType?: string,
): boolean {
  if (!stateObj) return false;
  if (popupType && NON_BOOLEAN_POPUP_TYPES.has(popupType)) return false;
  const domain = stateObj.entity_id.split('.')[0];
  return domain === 'switch' || domain === 'input_boolean';
}
