import './cards/m3e-alarm-card';
import './cards/m3e-assist-card';
import './cards/m3e-calendar-card';
import './cards/m3e-calendar-card';
import './cards/m3e-camera-card';
import './cards/m3e-distribution-card';
import './cards/m3e-find-card';
import './cards/m3e-glance-card';
import './cards/m3e-goal-card';
import './cards/m3e-history-card';
import './cards/m3e-light-card';
import './cards/m3e-light-control-card';
import './cards/m3e-light-group-card';
import './cards/m3e-mealie-card';
import './cards/m3e-media-bar-card';
import './cards/m3e-media-player-card';
import './cards/m3e-people-card';
import { M3EPlantCard } from './cards/m3e-plant-card';
import './cards/m3e-popup-card';
import './cards/m3e-remote-card';
import './components/m3e-dynamic-icon';
import './components/m3e-badge';
import './components/m3e-checkbox';
import './components/m3e-confirm-dialog';
import './components/m3e-connected-stepper';
import './components/m3e-date-nav';
import './components/m3e-date-picker';
import './components/m3e-time-picker';
import './components/m3e-text-field';
import './components/m3e-circular-progress';
import './components/m3e-linear-progress';
import './components/m3e-setting-button';
import './cards/m3e-scene-card';
import './cards/m3e-setting-button-card';
import './cards/m3e-stack-card';
import './cards/m3e-status-badge';
import './cards/m3e-gallery-card';
import './cards/m3e-status-card';
import './cards/m3e-swipe-card';
import './cards/m3e-tabs-card';
import './cards/m3e-thermostat-card';
import './cards/m3e-timeline-card';
import './cards/m3e-multistate-timeline-card';
import './cards/m3e-timer-card';
import './cards/m3e-todo-card';
import './cards/m3e-toggle-card';
import './cards/m3e-train-card';
import './cards/m3e-transit-card';
import './features/m3e-timeline-feature';
import './features/m3e-selector-feature';
import { initM3ENavigationPickerBridge } from './utils/navigation-picker-bridge';
import { isMultiStateEntity } from './utils/multistate-history';

export const M3E_CARDS_VERSION = '0.1.0-alpha.150';

if (typeof console !== 'undefined' && typeof window !== 'undefined') {
  console.info(
    `%c M3E-CARDS %c v${M3E_CARDS_VERSION} `,
    'color:#062e6f;background:#a8c7fa;font-weight:700;border-radius:4px 0 0 4px;padding:1px 6px;',
    'color:#e3e2e6;background:#29292f;font-weight:600;border-radius:0 4px 4px 0;padding:1px 6px;',
  );
}

initM3ENavigationPickerBridge();

export { M3EAlarmCard } from './cards/m3e-alarm-card';
export { M3EAssistCard } from './cards/m3e-assist-card';
export { M3ECalendarCard } from './cards/m3e-calendar-card';
export { M3ECameraCard } from './cards/m3e-camera-card';
export { M3EDistributionCard } from './cards/m3e-distribution-card';
export type {
  M3EDistributionCardConfig,
  M3EDistributionEntityConfig,
} from './cards/m3e-distribution-card';
export { M3EFindCard } from './cards/m3e-find-card';
export { M3EGalleryCard } from './cards/m3e-gallery-card';
export { M3EGlanceCard } from './cards/m3e-glance-card';
export { M3EHistoryCard } from './cards/m3e-history-card';
export { M3ELightCard, M3ESliderCard } from './cards/m3e-light-card';
export { M3ELightControlCard } from './cards/m3e-light-control-card';
export { M3ELightGroupCard } from './cards/m3e-light-group-card';
export { M3EMealieCard } from './cards/m3e-mealie-card';
export { M3EMediaBarCard } from './cards/m3e-media-bar-card';
export { M3EMediaPlayerCard } from './cards/m3e-media-player-card';
export { M3EPeopleCard } from './cards/m3e-people-card';
export { M3EPlantCard } from './cards/m3e-plant-card';
export type { M3EPlantCardConfig } from './cards/m3e-plant-card';
export { M3EPopupCard } from './cards/m3e-popup-card';
export { M3ERemoteCard } from './cards/m3e-remote-card';
export { M3ESceneCard } from './cards/m3e-scene-card';
export { M3ESettingButton } from './components/m3e-setting-button';
export { M3ECircularProgress } from './components/m3e-circular-progress';
export { M3ELinearProgress } from './components/m3e-linear-progress';
export { M3EBadge } from './components/m3e-badge';
export { M3ECheckbox } from './components/m3e-checkbox';
export { M3EConfirmDialog } from './components/m3e-confirm-dialog';
export { M3EDateNav } from './components/m3e-date-nav';
export { M3EMealiePlanDialog } from './components/m3e-mealie-plan-dialog';
export { M3EGoalCard } from './cards/m3e-goal-card';
export { M3EGoalPopup } from './components/m3e-goal-popup';
export type { M3eGoalCardConfig, M3eGoalBreakdownItem } from './utils/goal-core';
export { M3ESingleSelector } from './components/m3e-single-selector';
export { M3EAlarmoPopup } from './components/m3e-alarmo-popup';
export { M3ECameraPopup } from './components/m3e-camera-popup';
export { M3ESettingButtonCard } from './cards/m3e-setting-button-card';
export { M3EStackCard } from './cards/m3e-stack-card';
export { M3EStatusBadge } from './cards/m3e-status-badge';
export { M3EStatusCard } from './cards/m3e-status-card';
export { M3ESwipeCard } from './cards/m3e-swipe-card';
export { M3ETabsCard } from './cards/m3e-tabs-card';
export { M3EThermostatCard } from './cards/m3e-thermostat-card';
export { M3ETimelineCard } from './cards/m3e-timeline-card';
export { M3EMultistateTimelineCard } from './cards/m3e-multistate-timeline-card';
export { M3eTimerCard } from './cards/m3e-timer-card';
export { M3ETodoCard } from './cards/m3e-todo-card';
export { M3EToggleCard } from './cards/m3e-toggle-card';
export { M3eTrainCard } from './cards/m3e-train-card';
export { M3eTransitCard } from './cards/m3e-transit-card';
export { M3ETimelineFeature } from './features/m3e-timeline-feature';
export { M3ESelectorFeature } from './features/m3e-selector-feature';
export type {
  HomeAssistant,
  HassEntity,
  M3EAlarmCardConfig,
  M3EAssistCardConfig,
  M3ECalendarCardConfig,
  M3ECameraAspectRatio,
  M3ECameraCardConfig,
  M3ECameraViewMode,
  M3EFindCardConfig,
  M3EFindCardMode,
  M3EGlanceCardConfig,
  M3EGlanceItemConfig,
  M3EHistoryCardConfig,
  M3ELightCardConfig,
  M3ESliderCardConfig,
  M3ELightControlCardConfig,
  M3ELightGroupCardConfig,
  M3EMealieCardConfig,
  M3EMealieSortOrder,
  M3EMediaBarCardConfig,
  M3EMediaPlayerCardConfig,
  M3EPeopleCardConfig,
  M3EPeopleItemConfig,
  M3EPopupCardConfig,
  M3ERemoteCardConfig,
  M3ERemoteCustomControl,
  M3ERemoteCustomSegment,
  M3ESceneCardConfig,
  M3ESettingButtonCardConfig,
  M3ESettingButtonVariant,
  M3EStackCardConfig,
  M3EStackItemConfig,
  M3EStatusCardConfig,
  M3EStatusPopupType,
  M3ESwipeCardConfig,
  M3ESwipeIndicatorPosition,
  M3ESwipeIndicatorStyle,
  M3ESwipeTransitionStyle,
  M3ETabItemConfig,
  M3ETabsCardConfig,
  M3EThermostatCardConfig,
  M3ETimelineCardConfig,
  M3EMultistateTimelineCardConfig,
  M3ETimelineFeatureConfig,
  M3ETimerCardConfig,
  M3ETodoCardConfig,
  M3EToggleCardConfig,
  M3ETrainCardConfig,
  M3ETransitCardConfig,
} from './types/home-assistant';

import type { HomeAssistant, LovelaceCardConfig } from './types/home-assistant';

export interface CustomCardEntitySuggestion {
  config: LovelaceCardConfig;
  label?: string;
}

interface CustomCardEntry {
  type: string;
  name: string;
  description: string;
  preview?: boolean;
  documentationURL?: string;
  getEntitySuggestion?: (
    hass: HomeAssistant,
    entityId: string,
  ) => CustomCardEntitySuggestion | CustomCardEntitySuggestion[] | null;
}

interface CustomCardFeatureEntry {
  type: string;
  name: string;
  configurable?: boolean;
  isSupported?: (arg1: unknown, arg2?: unknown) => boolean;
}

declare global {
  interface Window {
    customCards?: CustomCardEntry[];
    customBadges?: CustomCardEntry[];
    customCardFeatures?: CustomCardFeatureEntry[];
  }
}

function getDomain(entityId: string): string {
  return entityId.split('.')[0] ?? '';
}

function isLightGroupEntity(hass: HomeAssistant, entityId: string): boolean {
  if (getDomain(entityId) !== 'light') return false;
  const members = hass?.states?.[entityId]?.attributes?.entity_id;
  return Array.isArray(members) && members.length > 0;
}

function isNumericSensor(hass: HomeAssistant, entityId: string): boolean {
  if (getDomain(entityId) !== 'sensor') return false;
  const st = hass?.states?.[entityId];
  if (!st) return false;
  if (typeof st.attributes?.unit_of_measurement === 'string' && st.attributes.unit_of_measurement) {
    return true;
  }
  const n = Number(st.state);
  return st.state !== '' && !Number.isNaN(n) && Number.isFinite(n);
}

const TOGGLE_DOMAINS = new Set([
  'switch',
  'input_boolean',
  'fan',
  'humidifier',
  'lock',
  'valve',
  'siren',
]);

const SCENE_DOMAINS = new Set(['scene', 'script', 'button', 'input_button', 'automation']);

const STATUS_CARD_DOMAINS = new Set([
  'sensor',
  'binary_sensor',
  'climate',
  'media_player',
  'remote',
  'select',
  'input_select',
  'switch',
  'cover',
  'lock',
  'fan',
  'vacuum',
  'weather',
  'alarm_control_panel',
  'timer',
  'counter',
  'number',
  'input_number',
  'calendar',
  'water_heater',
  'humidifier',
  'device_tracker',
  'person',
]);

const GLANCE_DOMAINS = new Set([
  'sensor',
  'binary_sensor',
  'weather',
  'climate',
  'lock',
  'cover',
  'alarm_control_panel',
  'person',
]);

const BADGE_DOMAINS = new Set([
  'sensor',
  'binary_sensor',
  'person',
  'device_tracker',
  'climate',
  'weather',
  'lock',
  'cover',
  'alarm_control_panel',
  'timer',
  'counter',
  'number',
  'input_number',
  'switch',
  'light',
  'fan',
  'media_player',
  'vacuum',
]);

function registerCard(entry: CustomCardEntry): void {
  window.customCards = window.customCards || [];
  if (!window.customCards.some((c) => c.type === entry.type)) {
    window.customCards.push(entry);
  }
}

function registerBadge(entry: CustomCardEntry): void {
  window.customBadges = window.customBadges || [];
  if (!window.customBadges.some((c) => c.type === entry.type)) {
    window.customBadges.push(entry);
  }
}

const SLIDER_DOMAINS = new Set([
  'light',
  'cover',
  'fan',
  'valve',
  'humidifier',
  'number',
  'input_number',
]);

registerCard({
  type: 'm3e-todo-card',
  name: 'M3E To-do Card',
  description:
    'Material 3 Expressive to-do card with expandable source groups, swipe quick actions, M3 completion checkboxes, and task editor popup.',
  preview: true,
  getEntitySuggestion: (_hass, entityId) => {
    if (getDomain(entityId) !== 'todo') return null;
    return { config: { type: 'custom:m3e-todo-card', entities: [entityId] } };
  },
});

registerCard({
  type: 'm3e-calendar-card',
  name: 'M3E Calendar Card',
  description:
    'Material 3 Expressive calendar card with date range picker, expandable calendar groups, swipe quick actions, and native event editor popup.',
  preview: true,
  getEntitySuggestion: (_hass, entityId) => {
    if (getDomain(entityId) !== 'calendar') return null;
    return { config: { type: 'custom:m3e-calendar-card', entities: [entityId] } };
  },
});

registerCard({
  type: 'm3e-slider-card',
  name: 'Slider Card',
  description:
    'Google Home–style horizontal slider tile for lights, covers (curtains, blinds, garage doors), fans, and numbers with vertical capsule popup.',
  preview: true,
  getEntitySuggestion: (_hass, entityId) => {
    if (!SLIDER_DOMAINS.has(getDomain(entityId))) return null;
    return { config: { type: 'custom:m3e-slider-card', entity: entityId } };
  },
});

registerCard({
  type: 'm3e-status-card',
  name: 'Status Card',
  description:
    'Google Home–style status tile with dual state icons, device sibling auto-discovery, and modular popups (Sensor, Selector, Climate, Remote, Media).',
  preview: true,
  getEntitySuggestion: (_hass, entityId) => {
    const domain = getDomain(entityId);
    if (!STATUS_CARD_DOMAINS.has(domain)) return null;
    const popup_type =
      domain === 'sensor' || domain === 'binary_sensor'
        ? 'sensor'
        : domain === 'counter'
          ? 'counter'
          : domain === 'input_number' || domain === 'number'
            ? 'input_number'
            : domain === 'climate'
              ? 'climate'
              : domain === 'media_player'
                ? 'media'
                : domain === 'remote'
                  ? 'remote'
                  : domain === 'select' || domain === 'input_select'
                    ? 'selector'
                    : domain === 'alarm_control_panel'
                      ? 'alarm'
                      : 'custom';
    return {
      config: { type: 'custom:m3e-status-card', entity: entityId, popup_type },
    };
  },
});

registerCard({
  type: 'm3e-toggle-card',
  name: 'Toggle Card',
  description:
    'Google Home–style switch/outlet toggle tile with morphing vertical switch popup.',
  preview: true,
  getEntitySuggestion: (_hass, entityId) => {
    if (!TOGGLE_DOMAINS.has(getDomain(entityId))) return null;
    return { config: { type: 'custom:m3e-toggle-card', entity: entityId } };
  },
});

const SETTING_BUTTON_DOMAINS = new Set([
  'switch',
  'input_boolean',
  'light',
  'fan',
  'automation',
  'script',
]);

registerCard({
  type: 'm3e-setting-button-card',
  name: 'Setting Button',
  description:
    'Material 3 Expressive Android Settings–style MainSwitchBar pill toggle with concentric press expansion and spring switch animation.',
  preview: true,
  getEntitySuggestion: (_hass, entityId) => {
    if (!SETTING_BUTTON_DOMAINS.has(getDomain(entityId))) return null;
    return {
      config: { type: 'custom:m3e-setting-button-card', entity: entityId },
    };
  },
});

registerCard({
  type: 'm3e-scene-card',
  name: 'Scene / Button Card',
  description:
    'Google Home–style one-tap scene, script, or button tile with animated activation feedback.',
  preview: true,
  getEntitySuggestion: (_hass, entityId) => {
    if (!SCENE_DOMAINS.has(getDomain(entityId))) return null;
    return { config: { type: 'custom:m3e-scene-card', entity: entityId } };
  },
});

registerCard({
  type: 'm3e-light-control-card',
  name: 'Light Control (All on / All off)',
  description:
    'Google Home–style dual-choice pill switch with sliding indicator to turn on/off lights or all home lights.',
  preview: true,
  getEntitySuggestion: (hass, entityId) => {
    if (!isLightGroupEntity(hass, entityId)) return null;
    return {
      config: { type: 'custom:m3e-light-control-card', entities: [entityId] },
    };
  },
});

registerCard({
  type: 'm3e-light-group-card',
  name: 'Light Group Card',
  description:
    'Google Home–style expandable light group bar with aggregate brightness slider and 2-column child light grid.',
  preview: true,
  getEntitySuggestion: (hass, entityId) => {
    if (!isLightGroupEntity(hass, entityId)) return null;
    return { config: { type: 'custom:m3e-light-group-card', entity: entityId } };
  },
});

const assistCardEntry: CustomCardEntry = {
  type: 'm3e-assist-card',
  name: 'Assist & Mode Bar',
  description:
    'Google Home–style "Ask Home" Assist bar with a left Home/Away input_select mode selector.',
  preview: true,
  getEntitySuggestion: (_hass, entityId) => {
    const domain = getDomain(entityId);
    if (domain !== 'input_select' && domain !== 'select') return null;
    return { config: { type: 'custom:m3e-assist-card', entity: entityId } };
  },
};
registerCard(assistCardEntry);
registerBadge(assistCardEntry);

registerCard({
  type: 'm3e-glance-card',
  name: 'At a Glance Strip',
  description:
    'Google Home–style horizontally scrollable At a Glance bar with circular tonal icon badges and per-entity state/attribute customization.',
  preview: true,
  getEntitySuggestion: (_hass, entityId) => {
    if (!GLANCE_DOMAINS.has(getDomain(entityId))) return null;
    return {
      config: { type: 'custom:m3e-glance-card', items: [{ entity: entityId }] },
    };
  },
});

registerCard({
  type: 'm3e-people-card',
  name: 'People Glance',
  description:
    'At a Glance card dedicated to people (avatar, name, location) with scrollable, full-row, vertical list, and compact layout modes.',
  preview: true,
  getEntitySuggestion: (_hass, entityId) => {
    const domain = getDomain(entityId);
    if (domain !== 'person' && domain !== 'device_tracker') return null;
    return {
      config: { type: 'custom:m3e-people-card', items: [{ entity: entityId }] },
    };
  },
});

registerCard({
  type: 'm3e-distribution-card',
  name: 'Distribution Card',
  description:
    'Material 3 Expressive segmented distribution & capacity card with grouped segments, warning threshold, and interactive breakdown popup.',
  preview: true,
});

registerCard({
  type: 'm3e-plant-card',
  name: 'Plant Card',
  description:
    'Coplanar Material 3 Expressive plant monitor card supporting Olen/homeassistant-plant (optimal ranges & thresholds) and standalone individual sensors.',
  preview: true,
  getEntitySuggestion: M3EPlantCard.getEntitySuggestion,
});

registerCard({
  type: 'm3e-thermostat-card',
  name: 'Thermostat Card',
  description:
    'Full-width Google Home–style thermostat card with +/- pill steppers, heat/cool semantic colors, offline state, and full climate dial popup.',
  preview: true,
  getEntitySuggestion: (_hass, entityId) => {
    if (getDomain(entityId) !== 'climate') return null;
    return { config: { type: 'custom:m3e-thermostat-card', entity: entityId } };
  },
});

registerCard({
  type: 'm3e-stack-card',
  name: 'Stack',
  description:
    'Google Home–style comparison card to list and compare multiple sensors side-by-side with customizable header icon and title.',
  preview: true,
  getEntitySuggestion: (hass, entityId) => {
    if (!isNumericSensor(hass, entityId)) return null;
    const friendly = String(hass?.states?.[entityId]?.attributes?.friendly_name ?? '').trim();
    return {
      config: {
        type: 'custom:m3e-stack-card',
        ...(friendly ? { title: friendly } : {}),
        items: [{ entity: entityId }],
      },
    };
  },
});

registerCard({
  type: 'm3e-media-bar-card',
  name: 'Media Bar',
  description:
    'Footer-ready Google Home–style media player bar with squircle artwork, auto-scrolling marquee metadata, Cast/Source selector, and Play/Pause button.',
  preview: true,
  getEntitySuggestion: (_hass, entityId) => {
    if (getDomain(entityId) !== 'media_player') return null;
    return { config: { type: 'custom:m3e-media-bar-card', entity: entityId } };
  },
});

registerCard({
  type: 'm3e-media-player-card',
  name: 'Media Player',
  description:
    'Full-bleed Material 3 Expressive media player card with dynamic artwork color extraction, shape-morphing Play/Pause, and animated wavy progress slider.',
  preview: true,
  getEntitySuggestion: (_hass, entityId) => {
    if (getDomain(entityId) !== 'media_player') return null;
    return { config: { type: 'custom:m3e-media-player-card', entity: entityId } };
  },
});

registerCard({
  type: 'm3e-popup-card',
  name: 'Pop-up Card',
  description:
    'Customizable Material 3 Expressive pop-up container with entity header button, native HA Add card picker / vertical-stack support, and hash/path navigation trigger.',
  preview: true,
});

registerCard({
  type: 'm3e-tabs-card',
  name: 'Tabs Card',
  description:
    'Flat Material 3 Expressive animated tab pills (up to 4 tabs) with morphing active indicator, 12-column card grid per tab, and native HA drag-and-drop / Add card editor.',
  preview: true,
});

registerCard({
  type: 'm3e-swipe-card',
  name: 'Swipe Card',
  description:
    'Lightweight native CSS Scroll Snap swipe container with Material 3 Expressive spring-physics Liquid Bubble & Elastic Worm SVG page indicators, visibility conditions, auto-height, reset-after, and state entity sync.',
  preview: true,
});

registerCard({
  type: 'm3e-remote-card',
  name: 'Remote Card',
  description:
    'Google Home–style Material 3 Expressive TV & Media remote card with gesture touchpad / D-Pad, volume rocker, out-of-the-box multi-platform commands, and custom native buttons & segmented pills.',
  preview: true,
  getEntitySuggestion: (_hass, entityId) => {
    const domain = getDomain(entityId);
    if (domain !== 'remote' && domain !== 'media_player') return null;
    return { config: { type: 'custom:m3e-remote-card', entity: entityId } };
  },
});

registerCard({
  type: 'm3e-history-card',
  name: 'History Card',
  description:
    'Fitbit–style Material 3 Expressive history card with Week/Month capsule bar carousel, cumulative stats, touch swipe, and multi-sensor line/dot analytics.',
  preview: true,
  getEntitySuggestion: (hass, entityId) => {
    if (!isNumericSensor(hass, entityId) && getDomain(entityId) !== 'counter') return null;
    return {
      config: {
        type: 'custom:m3e-history-card',
        entity: entityId,
        chart_style: 'bar',
        default_range: 'M',
      },
    };
  },
});

registerCard({
  type: 'm3e-gallery-card',
  name: 'Photo Gallery Carousel',
  description:
    'Material 3 Carousel photo & art gallery with dynamic focal masking, folder sensors, fullscreen M3 preview popup, Chromecast casting, and Samsung Frame Art support.',
  preview: true,
  getEntitySuggestion: (hass, entityId) => {
    if (getDomain(entityId) !== 'sensor') return null;
    const attrs = hass?.states?.[entityId]?.attributes;
    if (!attrs || (attrs.file_list === undefined && attrs.images === undefined)) return null;
    return {
      config: {
        type: 'custom:m3e-gallery-card',
        folder_sensor: entityId,
        carousel_layout: 'multi_browse',
        action_mode: 'cast',
      },
    };
  },
});

registerCard({
  type: 'm3e-transit-card',
  name: 'Transit Departures (GTFS)',
  description:
    'Material 3 Expressive public transit departures board supporting both GTFS Realtime (bcpearce) and GTFS2 (vingerha), with auto stop grouping, line filters, live status, and vehicle map popup.',
  preview: true,
  getEntitySuggestion: (hass, entityId) => {
    if (!entityId.startsWith('sensor.')) return null;
    const ent = hass?.states?.[entityId];
    if (!ent) return null;
    const a = ent.attributes as Record<string, unknown>;
    const isTransit =
      Array.isArray(a.next_departures) ||
      Array.isArray(a.departures) ||
      ((a.unit_of_measurement === 'min' || a.device_class === 'duration') &&
        (a.route_id !== undefined || a.trip_id !== undefined)) ||
      entityId.toLowerCase().includes('gtfs');
    if (!isTransit) return null;
    return {
      config: {
        type: 'custom:m3e-transit-card',
        entities: [entityId],
        max_departures: 4,
        show_duration: true,
        show_map: true,
      },
    };
  },
});

registerCard({
  type: 'm3e-train-card',
  name: 'Train Station Board (MyTreno / ViaggiaTreno)',
  description:
    'Material 3 Expressive railway station departures & arrivals board for MyTreno / ViaggiaTreno sensors, with sliding direction toggle, destination filter chips, live platform & delay pills, and vertical route stops sheet.',
  preview: true,
  getEntitySuggestion: (hass, entityId) => {
    if (!entityId.startsWith('sensor.')) return null;
    const ent = hass?.states?.[entityId];
    if (!ent) return null;
    const a = ent.attributes as Record<string, unknown>;
    const isTrain =
      Array.isArray(a.partenze) ||
      Array.isArray(a.arrivi) ||
      Array.isArray(a.departures) ||
      Array.isArray(a.arrivals) ||
      Array.isArray(a.trains) ||
      /mytreno|viaggiatreno|trenitalia|treni|train/i.test(entityId);
    if (!isTrain) return null;
    return {
      config: {
        type: 'custom:m3e-train-card',
        entity: entityId,
        max_trains: 6,
        show_filters: true,
      },
    };
  },
});

registerCard({
  type: 'm3e-alarm-card',
  name: 'Alarm Card (Alexa)',
  description:
    'Material 3 Expressive alarm carousel mirroring Timer Card, auto-detecting active and disabled Alexa Media Player alarms with native enable/disable, skip next, delete, and create actions.',
  preview: true,
  getEntitySuggestion: (_hass, entityId) => {
    if (!entityId.toLowerCase().endsWith('_next_alarm')) return null;
    return {
      config: {
        type: 'custom:m3e-alarm-card',
        entity: entityId,
        auto_detect: true,
        show_disabled: true,
      },
    };
  },
});

registerCard({
  type: 'm3e-todo-card',
  name: 'M3E To-do Card',
  description:
    'Material 3 Expressive to-do card with expandable source groups, swipe quick actions, M3 completion checkboxes, and task editor popup.',
  preview: true,
  getEntitySuggestion: (_hass, entityId) => {
    if (getDomain(entityId) !== 'todo') return null;
    return { config: { type: 'custom:m3e-todo-card', entities: [entityId] } };
  },
});

registerCard({
  type: 'm3e-calendar-card',
  name: 'Calendar Card',
  description:
    'Material 3 Expressive multi-calendar range picker with expandable calendar groups, swipe quick actions, and native event create/edit/delete popup.',
  preview: true,
  getEntitySuggestion: (_hass, entityId) => {
    if (!entityId.startsWith('calendar.')) return null;
    return {
      config: {
        type: 'custom:m3e-calendar-card',
        entities: [entityId],
        default_view: 'calendar',
        initial_days: 4,
        show_create_button: true,
      },
    };
  },
});

registerCard({
  type: 'm3e-timer-card',
  name: 'Timer Card',
  description:
    'Google Clock–inspired Material 3 Expressive timer card with circular ring countdown, auto-detect for HA timers, Voice Assistant, Alexa Media Player, and Google Home timers, assigned timer labels, and custom stop actions.',
  preview: true,
  getEntitySuggestion: (_hass, entityId) => {
    const low = entityId.toLowerCase();
    if (
      !low.startsWith('timer.') &&
      !low.endsWith('_next_timer') &&
      !low.endsWith('_timers')
    ) {
      return null;
    }
    return {
      config: {
        type: 'custom:m3e-timer-card',
        entity: entityId,
        tap_action: 'more-info',
      },
    };
  },
});

registerCard({
  type: 'm3e-timeline-card',
  name: 'Timeline Track',
  description:
    'Material 3 Expressive horizontal segmented timeline track with separated capsule pills, guaranteed micro-pulse dots, compact mode, and interactive scrubber tooltip.',
  preview: true,
  getEntitySuggestion: (_hass, entityId) => {
    const dom = getDomain(entityId);
    if (!['binary_sensor', 'person', 'device_tracker', 'switch', 'light', 'climate', 'lock', 'cover'].includes(dom)) {
      return null;
    }
    return {
      config: {
        type: 'custom:m3e-timeline-card',
        entity: entityId,
        hours_to_show: 24,
      },
    };
  },
});

registerCard({
  type: 'm3e-mealie-card',
  name: 'Mealie Recipes & Cooking Mode',
  description:
    'Material 3 Expressive Mealie recipe browser with search, URL import, random picker, servings scaler, and fullscreen step-by-step Cooking Mode with integrated timer.',
  preview: true,
});

registerCard({
  type: 'm3e-camera-card',
  name: 'Camera Live & Timeline',
  description:
    'Material 3 Expressive live camera card with snapshot/live preview, M3E loading/unavailable states, and shared split-pane state & AI detection timeline popup.',
  preview: true,
  getEntitySuggestion: (_hass, entityId) => {
    if (!entityId.startsWith('camera.')) return null;
    return {
      config: {
        type: 'custom:m3e-camera-card',
        entity: entityId,
      },
    };
  },
});

registerCard({
  type: 'm3e-find-card',
  name: 'Find Devices (SmartThings Find)',
  description:
    'Material 3 Expressive device tracker map card (single & multi-device carousel) with Ring, Refresh, battery/direction badges, and split-pane Location History.',
  preview: true,
  getEntitySuggestion: (hass, entityId) => {
    if (!entityId.startsWith('device_tracker.')) return null;
    const attrs = hass?.states?.[entityId]?.attributes ?? {};
    const locType = String(attrs.location_type ?? '').toUpperCase();
    if (locType !== 'FMM' && locType !== 'TRACKER' && !('last_seen_local' in attrs)) return null;
    return {
      config: {
        type: 'custom:m3e-find-card',
        mode: 'single',
        entity: entityId,
      },
    };
  },
});

registerCard({
  type: 'm3e-multistate-timeline-card',
  name: 'Multi-State Timeline',
  description:
    'Material 3 Expressive vertical timeline card for multi-state discrete entities (weather, person, select, enum sensors) with proportional duration bars and side-sheet history popup.',
  preview: true,
  getEntitySuggestion: (hass, entityId) => {
    const stateObj = hass?.states?.[entityId];
    if (!isMultiStateEntity(stateObj)) return null;
    return {
      config: {
        type: 'custom:m3e-multistate-timeline-card',
        entity: entityId,
        hours_to_show: 24,
        max_items: 5,
      },
    };
  },
});

if (typeof window !== 'undefined') {
  window.customCardFeatures = window.customCardFeatures || [];
  if (!window.customCardFeatures.some((f) => f.type === 'm3e-timeline-feature')) {
    window.customCardFeatures.push({
      type: 'm3e-timeline-feature',
      name: 'M3E Timeline Track',
      configurable: true,
      isSupported: (arg1: unknown, arg2?: unknown) => {
        const ctx = arg2 as { entity_id?: string } | undefined;
        const st = arg1 as { entity_id?: string } | undefined;
        return Boolean(ctx?.entity_id || st?.entity_id);
      },
    });
  }
  if (!window.customCardFeatures.some((f) => f.type === 'm3e-selector-feature')) {
    window.customCardFeatures.push({
      type: 'm3e-selector-feature',
      name: 'M3E Selector',
      configurable: true,
      isSupported: (arg1: unknown, arg2?: unknown) => {
        const ctx = arg2 as { entity_id?: string } | undefined;
        const st = arg1 as { entity_id?: string } | undefined;
        return Boolean(ctx?.entity_id || st?.entity_id);
      },
    });
  }
}

const statusBadgeEntry: CustomCardEntry = {
  type: 'm3e-status-badge',
  name: 'Status Badge',
  description:
    'Compact Material 3 Expressive status badge (Glance Mini, Split Tonal Pill, Minimal Dot, Squircle Alert) for dashboard headers or compact grids.',
  preview: true,
  getEntitySuggestion: (_hass, entityId) => {
    if (!BADGE_DOMAINS.has(getDomain(entityId))) return null;
    return { config: { type: 'custom:m3e-status-badge', entity: entityId } };
  },
};
registerBadge(statusBadgeEntry);
registerCard(statusBadgeEntry);

registerCard({
  type: 'm3e-goal-card',
  name: 'Goal Card',
  description:
    'Material 3 Expressive goal tracker card (sleep duration & stages, steps, water, custom targets) with connected stepper, dashed typical ranges and tune sub-sheet.',
  preview: true,
});
