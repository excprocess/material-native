import type { HassEntity, HomeAssistant } from '../types/home-assistant';

export type CastActionKind = 'stop_casting' | 'cast_my_audio' | null;

export interface IntegrationInfo {
  platform: string;
  name: string;
  path: string;
}

/**
 * Android Intent URI to open system Cast settings directly from HA Companion WebView / Chrome Android.
 * (Optional future alternative: `intent:#Intent;package=com.google.android.apps.chromecast.app;end`.)
 */
export const ANDROID_CAST_SETTINGS_INTENT =
  'intent:#Intent;action=android.settings.CAST_SETTINGS;end';

const MEDIA_PLAYER_SUPPORT_TURN_OFF = 256;

export function isGoogleCastDevice(
  hass: HomeAssistant | undefined,
  entityId?: string,
): boolean {
  if (!hass || !entityId) return false;
  return hass.entities?.[entityId]?.platform === 'cast';
}

export function isCastActivelyCasting(stateObj?: HassEntity): boolean {
  if (!stateObj) return false;
  const st = String(stateObj.state ?? '').toLowerCase();
  if (st === 'playing' || st === 'paused' || st === 'buffering') return true;
  if (st === 'off' || st === 'idle' || st === 'standby' || st === 'unavailable' || st === 'unknown') {
    return false;
  }
  const appId = stateObj.attributes?.app_id;
  return typeof appId === 'string' && appId.trim().length > 0;
}

export function isAndroidClient(ua?: string): boolean {
  const agent = ua ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  return /Android/i.test(agent);
}

/**
 * Resolve which Cast action (if any) is genuinely supported for both the target
 * entity and the current client.
 */
export function resolveCastAction(
  hass: HomeAssistant | undefined,
  entityId?: string,
  ua?: string,
): CastActionKind {
  if (!entityId || !isGoogleCastDevice(hass, entityId)) return null;
  const stateObj = hass?.states?.[entityId];
  if (isCastActivelyCasting(stateObj)) {
    return 'stop_casting';
  }
  const st = String(stateObj?.state ?? '').toLowerCase();
  if (
    (st === 'off' || st === 'idle' || st === 'standby') &&
    isAndroidClient(ua)
  ) {
    return 'cast_my_audio';
  }
  return null;
}

/**
 * Stop an active Google Cast session: uses `media_player.turn_off` when TURN_OFF
 * feature bit (256) is supported (or features omitted), otherwise falls back to `media_stop`.
 */
export function stopCastPlayback(
  hass: HomeAssistant | undefined,
  entityId?: string,
): void {
  if (!hass || !entityId) return;
  const stateObj = hass.states?.[entityId];
  const features = Number(stateObj?.attributes?.supported_features);
  const canTurnOff =
    !Number.isFinite(features) || (features & MEDIA_PLAYER_SUPPORT_TURN_OFF) !== 0;
  hass.callService('media_player', canTurnOff ? 'turn_off' : 'media_stop', {
    entity_id: entityId,
  });
}

export function launchAndroidCastSettings(): void {
  if (typeof window === 'undefined') return;
  window.location.href = ANDROID_CAST_SETTINGS_INTENT;
}

/**
 * Find an active `remote.*` entity belonging to the same Home Assistant device
 * as `entityId` (or an explicitly configured `remote_entity`).
 */
export function findAssociatedRemoteEntity(
  hass: HomeAssistant | undefined,
  entityId?: string,
  explicitRemote?: string,
): string | null {
  if (!hass) return null;
  if (explicitRemote && hass.states?.[explicitRemote]) {
    return explicitRemote;
  }
  if (!entityId) return null;
  const registry = hass.entities;
  const deviceId = registry?.[entityId]?.device_id;
  if (!deviceId || !registry) return null;

  for (const entry of Object.values(registry)) {
    if (
      entry.device_id === deviceId &&
      entry.entity_id.startsWith('remote.') &&
      !entry.disabled_by &&
      !entry.hidden_by &&
      Boolean(hass.states?.[entry.entity_id])
    ) {
      return entry.entity_id;
    }
  }
  return null;
}

function formatPlatformTitle(platform: string): string {
  return platform
    .split(/[_-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

/**
 * Resolve the Home Assistant integration name & settings path for `entityId`.
 * Returns null if the entity has no backing integration `platform`.
 */
export function resolveIntegrationInfo(
  hass: HomeAssistant | undefined,
  entityId?: string,
): IntegrationInfo | null {
  if (!hass || !entityId) return null;
  const platform = hass.entities?.[entityId]?.platform;
  if (typeof platform !== 'string' || !platform.trim()) return null;
  const clean = platform.trim();
  const localize = (hass as unknown as { localize?: (key: string) => string }).localize;
  const localized = localize?.(`component.${clean}.title`);
  const name =
    typeof localized === 'string' && localized.trim()
      ? localized.trim()
      : formatPlatformTitle(clean);
  return {
    platform: clean,
    name,
    path: `/config/integrations/integration/${encodeURIComponent(clean)}`,
  };
}
