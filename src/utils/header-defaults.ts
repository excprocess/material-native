import type { HomeAssistant } from '../types/home-assistant';
import type { M3EHeaderActionConfig } from '../types/popup-header';

const TURN_ON_OFF_MASK = 128 | 256; // MediaPlayer / Climate SUPPORT_TURN_ON | SUPPORT_TURN_OFF
const TOGGLEABLE_DOMAINS = new Set(['light', 'switch', 'input_boolean', 'fan', 'humidifier']);
const HISTORY_DOMAINS = new Set([
  'alarm_control_panel',
  'lock',
  'switch',
  'input_boolean',
  'climate',
  'binary_sensor',
  'light',
  'media_player',
  'sensor',
]);

/** Returns true if the entity supports a generic power/toggle button in the popup header. */
export function entitySupportsHeaderPower(
  hass: HomeAssistant | undefined,
  entityId: string | undefined,
): boolean {
  if (!entityId || !hass?.states) return false;
  const stateObj = hass.states[entityId];
  if (!stateObj) return false;
  const domain = entityId.split('.')[0];
  if (TOGGLEABLE_DOMAINS.has(domain)) return true;
  if (domain === 'media_player') {
    const features = Number(stateObj.attributes?.supported_features ?? 0);
    return (features & TURN_ON_OFF_MASK) !== 0;
  }
  if (domain === 'climate') {
    const hvacModes = stateObj.attributes?.hvac_modes;
    if (Array.isArray(hvacModes)) return hvacModes.includes('off');
    const features = Number(stateObj.attributes?.supported_features ?? 0);
    return (features & TURN_ON_OFF_MASK) !== 0;
  }
  return false;
}

/**
 * Returns true if the popup header should display the default `history` button.
 *
 * Allowed:
 * - alarm_control_panel, lock, switch, input_boolean, climate, binary_sensor, media_player
 * - single light.* (excludes light groups with attributes.entity_id[])
 * - non-numeric/textual sensor.* (excludes numeric sensors with unit_of_measurement/state_class/numeric state)
 */
export function entitySupportsHeaderHistory(
  hass: HomeAssistant | undefined,
  entityId: string | undefined,
): boolean {
  if (!entityId) return false;
  const domain = entityId.split('.')[0];
  if (!HISTORY_DOMAINS.has(domain)) return false;

  const stateObj = hass?.states?.[entityId];
  if (domain === 'light') {
    const members = stateObj?.attributes?.entity_id;
    if (Array.isArray(members) && members.length > 0) return false;
    return true;
  }
  if (domain === 'sensor') {
    if (!stateObj) return false;
    if (stateObj.attributes?.unit_of_measurement !== undefined && stateObj.attributes?.unit_of_measurement !== null && String(stateObj.attributes.unit_of_measurement).trim() !== '') {
      return false;
    }
    if (stateObj.attributes?.state_class) return false;
    const raw = String(stateObj.state ?? '').trim();
    if (raw !== '' && raw !== 'unavailable' && raw !== 'unknown' && Number.isFinite(Number(raw))) {
      return false;
    }
    return true;
  }
  return true;
}

/**
 * Single source of truth for default popup header action buttons,
 * driven generically by `hass` + `entityId` (with optional `extraDefaults` for atypical cards).
 */
export function resolveDefaultHeaderButtons(
  hass: HomeAssistant | undefined,
  entityId: string | undefined,
  extraDefaults?: M3EHeaderActionConfig[],
): M3EHeaderActionConfig[] {
  const buttons: M3EHeaderActionConfig[] = [];
  const trimmedId = entityId?.trim();
  const isIt = String(hass?.language ?? '').toLowerCase().startsWith('it');

  if (trimmedId) {
    if (entitySupportsHeaderPower(hass, trimmedId)) {
      buttons.push({
        id: 'power',
        shape: 'power_circle',
        icon: 'mdi:power',
        aria_label: 'Power',
        state_entity: trimmedId,
        tap_action: { action: 'toggle', entity: trimmedId },
      });
    }

    if (entitySupportsHeaderHistory(hass, trimmedId)) {
      buttons.push({
        id: 'history',
        shape: 'icon_transparent',
        icon: 'mdi:history',
        aria_label: isIt ? 'Cronologia' : 'History',
        tap_action: { action: 'm3e-history', entity: trimmedId },
      });
    }
  }

  if (extraDefaults?.length) {
    const seenIds = new Set(buttons.map((b) => b.id).filter(Boolean));
    for (const extra of extraDefaults) {
      if (extra.id && seenIds.has(extra.id)) continue;
      buttons.push(extra);
    }
  }

  return buttons;
}
