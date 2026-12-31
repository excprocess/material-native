import type { HassEntity, HomeAssistant } from '../types/home-assistant';

export interface AlexaMediaPlayerMatch {
  entityId: string;
  name: string;
  resolved: boolean;
}

export interface AlexaAlarmSoundOption {
  id: string;
  label: string;
}

/**
 * Resolves the Echo `media_player.*` entity corresponding to an Alexa Media Player
 * sensor (`sensor.*_next_timer`, `sensor.*_next_alarm`, etc.) via HA Device Registry
 * `device_id` first, with EN/IT slug fallback.
 */
export function resolveAlexaMediaPlayer(
  hass: HomeAssistant,
  sensorId: string,
): AlexaMediaPlayerMatch {
  const registry = hass.entities;
  const sensorReg = registry?.[sensorId];

  // 1. Authoritative language-independent match via shared Device Registry device_id
  if (sensorReg?.device_id && registry) {
    for (const entry of Object.values(registry)) {
      if (
        entry.device_id === sensorReg.device_id &&
        entry.entity_id.startsWith('media_player.') &&
        hass.states[entry.entity_id]
      ) {
        const mp = hass.states[entry.entity_id];
        return {
          entityId: entry.entity_id,
          name: String(mp.attributes.friendly_name || entry.entity_id),
          resolved: true,
        };
      }
    }
  }

  // 2. Fallback slug matching across EN/IT suffixes (alarm & timer sensors)
  const base = sensorId
    .replace(/^sensor\./, '')
    .replace(
      /_(next_alarm|prossimo_allarme|prossima_sveglia|alarm|allarme|sveglia|next_timer|prossimo_timer|timers|timer)$/i,
      '',
    );
  const candidate = `media_player.${base}`;
  if (hass.states[candidate]) {
    return {
      entityId: candidate,
      name: String(hass.states[candidate].attributes.friendly_name || candidate),
      resolved: true,
    };
  }

  const sensorEnt = hass.states[sensorId];
  const cleanName =
    String(sensorEnt?.attributes.friendly_name || sensorId)
      .replace(
        /\s*(next alarm|prossimo allarme|prossima sveglia|alarm|allarme|sveglia|next timer|prossimo timer|timers|timer)\s*$/i,
        '',
      )
      .trim() || sensorId;
  return { entityId: candidate, name: cleanName, resolved: false };
}

type ServiceSchema = { fields?: Record<string, unknown> } | undefined;

function getAlexaServices(hass?: HomeAssistant): Record<string, ServiceSchema> | undefined {
  const services = (
    hass as unknown as { services?: Record<string, Record<string, ServiceSchema>> } | undefined
  )?.services;
  return services?.alexa_media;
}

/** True when Alexa Media Player exposes `alexa_media.delete_timer` (#3820). */
export function hasAlexaDeleteTimer(hass?: HomeAssistant): boolean {
  return Boolean(getAlexaServices(hass)?.delete_timer);
}

/** True when Alexa Media Player exposes `alexa_media.update_alarm`. */
export function hasAlexaUpdateAlarm(hass?: HomeAssistant): boolean {
  return Boolean(getAlexaServices(hass)?.update_alarm);
}

/**
 * True when `alexa_media.create_alarm` / `update_alarm` supports per-alarm `sound_id` (#3917),
 * checked via service schema `fields.sound_id`.
 */
export function hasAlexaAlarmSoundId(
  hass?: HomeAssistant,
  service: 'create_alarm' | 'update_alarm' = 'create_alarm',
): boolean {
  const svc = getAlexaServices(hass)?.[service];
  return Boolean(svc && typeof svc === 'object' && svc.fields && 'sound_id' in svc.fields);
}

/**
 * Extracts `{ id, label }` sound entries from `select.<echo>_alarm_sound.attributes.sound_ids` (#3917).
 * Preserves both Echo catalog tone IDs and cached `MUSIC-<UUID>` asset IDs.
 */
export function extractAlexaSoundCatalog(soundEntity?: HassEntity): AlexaAlarmSoundOption[] {
  const raw = soundEntity?.attributes?.sound_ids;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const out: AlexaAlarmSoundOption[] = [];
  for (const [id, label] of Object.entries(raw as Record<string, unknown>)) {
    const cleanId = String(id ?? '').trim();
    const cleanLabel = String(label ?? '').trim();
    if (cleanId && cleanLabel) {
      out.push({ id: cleanId, label: cleanLabel });
    }
  }
  return out;
}

/**
 * Validates the AMP #3918 constraint for editing disabled alarms:
 * Amazon momentarily enables the alarm during schedule update, so the target time
 * must be strictly more than 5 minutes in the future.
 */
export function isDisabledAlarmEditTimeValid(
  hour: number,
  minute: number,
  nowMs: number = Date.now(),
): boolean {
  const now = new Date(nowMs);
  const candidate = new Date(nowMs);
  candidate.setHours(hour, minute, 0, 0);
  if (candidate.getTime() <= now.getTime()) {
    candidate.setDate(candidate.getDate() + 1);
  }
  return candidate.getTime() - nowMs > 5 * 60 * 1000;
}
