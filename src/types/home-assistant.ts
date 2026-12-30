import type {
  LovelaceCardFeatureConfig,
  M3EFeaturesPosition,
} from '../utils/ha-card-features';
import type { EntityNameConfig, StateContentConfig } from '../utils/entity-display';
import type { M3EPopupHeaderConfig } from './popup-header';
export * from './popup-header';

export interface HassEntity {
  entity_id: string;
  state: string;
  attributes: {
    friendly_name?: string;
    icon?: string;
    brightness?: number;
    color_temp_kelvin?: number;
    min_color_temp_kelvin?: number;
    max_color_temp_kelvin?: number;
    rgb_color?: [number, number, number];
    supported_color_modes?: string[];
    [key: string]: unknown;
  };
  last_changed?: string;
  last_updated?: string;
}

export interface HassEntityRegistryEntry {
  entity_id: string;
  device_id?: string | null;
  area_id?: string | null;
  platform?: string;
  disabled_by?: string | null;
  hidden_by?: string | null;
  entity_category?: string | null;
  options?: {
    light?: {
      favorite_colors?: Array<{
        rgb_color?: [number, number, number];
        color_temp_kelvin?: number;
      }>;
    };
  };
}

export interface HassDeviceRegistryEntry {
  id: string;
  name?: string | null;
  name_by_user?: string | null;
  area_id?: string | null;
  via_device_id?: string | null;
  model?: string | null;
  manufacturer?: string | null;
}

export interface HomeAssistant {
  states: Record<string, HassEntity>;
  entities?: Record<string, HassEntityRegistryEntry>;
  devices?: Record<string, HassDeviceRegistryEntry>;
  areas?: Record<string, { area_id: string; name: string; floor_id?: string | null }>;
  floors?: Record<string, { floor_id: string; name: string }>;
  formatEntityName?: (stateObj: HassEntity, type: EntityNameConfig) => string;
  formatEntityState?: (stateObj: HassEntity, state?: string) => string;
  formatEntityAttributeValue?: (stateObj: HassEntity, attribute: string, value?: unknown) => string;
  callService(
    domain: string,
    service: string,
    serviceData?: Record<string, unknown>,
  ): Promise<void> | void;
  callWS?<T = unknown>(msg: Record<string, unknown>): Promise<T>;
  callApi?<T = unknown>(method: string, path: string): Promise<T>;
  connection?: {
    subscribeMessage?<T = unknown>(
      callback: (event: T) => void,
      subscribeMessage: Record<string, unknown>,
    ): Promise<() => void>;
  };
  themes?: {
    darkMode?: boolean;
    theme?: string;
  };
  language?: string;
}

export interface LovelaceCardConfig {
  type: string;
  [key: string]: unknown;
}

export interface M3ELightColorPreset {
  label?: string;
  rgb_color?: [number, number, number];
  color_temp_kelvin?: number;
}

export interface M3ELightCardConfig extends LovelaceCardConfig {
  entity: string;
  name?: EntityNameConfig;
  icon?: string;
  /** Hide the secondary state/brightness line on the tile (default: false) */
  hide_state?: boolean;
  /** Use Home Assistant's native entity icon (ha-state-icon) instead of the default Google Home SVG */
  use_entity_icon?: boolean;
  /** Native Home Assistant state content selector (state, last_changed, or entity attributes) */
  state_content?: StateContentConfig;
  /** Use the light's actual rgb_color / color_temp_kelvin when ON (default: true). Set false to always use Material You theme primary. */
  use_light_color?: boolean;
  /** Allow dragging all the way to 0% to turn the light off (default: true) */
  allow_drag_off?: boolean;
  /** Optional custom color/temperature presets (falls back to HA favorite_colors + recent colors + defaults) */
  favorite_colors?: M3ELightColorPreset[];
  /** Optional scene entities linked to this light (in addition to auto-discovered Hue/device/area scenes) */
  scenes?: string[];
  /** Material 3 Expressive tile shape style: default (28px), pill (full stadium), expressive (morphs 20px <-> pill), compact (56px / 18px) */
  card_style?: M3ECardStyle;
  /** Open the popup in fullscreen mode (enables large / fullscreen_tonal header formats) */
  popup_fullscreen?: boolean;
  /** Unified first-level popup header customization */
  header?: M3EPopupHeaderConfig;
}

export type M3ESliderCardConfig = M3ELightCardConfig;

export interface M3EOptionIconConfig {
  option: string;
  icon: string;
}

export interface M3ESelectorFeatureConfig {
  type: string;
  entity?: string;
  name?: string;
  icon?: string;
  option_icons?: M3EOptionIconConfig[];
}

export type M3EStatusPopupType =
  | 'auto'
  | 'selector'
  | 'power_strip'
  | 'container'
  | 'counter'
  | 'input_number'
  | 'input_datetime'
  | 'sensor'
  | 'update'
  | 'climate'
  | 'remote'
  | 'media'
  | 'plant'
  | 'lock'
  | 'alarm'
  | 'camera'
  | 'custom'
  | 'none';

export type M3EHoldAction = 'popup' | 'more-info' | 'navigate' | 'none';
export type M3ETapAction = 'popup' | 'toggle' | 'navigate' | 'more-info' | 'none';
export type M3ECardStyle = 'default' | 'pill' | 'morph' | 'expressive' | 'compact';
export type M3ESubtitleFormat = 'auto' | 'relative' | 'time' | 'datetime' | 'raw';
export type M3ESubtitleVisibility = 'both' | 'on' | 'off';

export interface M3EAssistCardConfig extends LovelaceCardConfig {
  /** Optional input_select / select entity for Home/Away mode (replaces Google Home's presence dot on the left) */
  entity?: string;
  /** Placeholder text inside the Assist bar (e.g. "Ask Corazza's" or "Chiedi a Casa") */
  placeholder?: string;
  /** Assist pipeline ID ('preferred', 'last_used', or specific pipeline ID) */
  pipeline_id?: string;
  /** Start voice listening immediately when opening Assist (default: false = opens chat) */
  start_listening?: boolean;
}

export type M3EGlanceTapAction = 'popup' | 'more-info' | 'toggle' | 'navigate' | 'none';

export interface M3EGlanceItemConfig {
  /** Home Assistant entity ID */
  entity: string;
  /** Custom bottom label (defaults to entity friendly_name) */
  name?: string;
  /** Optional attribute to display as the primary top value (defaults to entity state) */
  attribute?: string;
  /** Optional secondary attribute appended after " • " on the bottom label (e.g. AQI • Moderate) */
  secondary_attribute?: string;
  /** Optional custom MDI icon override (empty = auto M3 / Google Home SVG) */
  icon?: string;
  /** Optional unit/suffix override (e.g. "°" instead of "°C") */
  unit?: string;
  /** Action on tap: more-info (default), popup, toggle, navigate, none */
  tap_action?: M3EGlanceTapAction;
  /** Target path / Bubble hash / script.* when tap_action is navigate */
  navigation_path?: string;
  /** Native M3E popup type when tap_action is popup (defaults to 'auto') */
  popup_type?: M3EStatusPopupType;
  /** Open delegated M3E popup fullscreen */
  popup_fullscreen?: boolean;
  /** Optional unified popup header configuration */
  header?: M3EPopupHeaderConfig;
  /** Optional popup sections forwarded to the shared M3E popup host */
  show_device_selectors?: boolean;
  show_device_entities?: boolean;
  show_env_charts?: boolean;
  show_battery_chart?: boolean;
  show_history_bar?: boolean;
  /** Optional Material 3 conditional badge anchored on the item icon */
  badge?: import('../utils/badge-engine').M3eBadgeConfig;
}

export interface M3EGlanceCardConfig extends LovelaceCardConfig {
  /** Ordered list of glance items displayed in the horizontal strip */
  items: M3EGlanceItemConfig[];
  /** Transparent background blending with dashboard (default: true). Set false to wrap in ha-card surface. */
  transparent?: boolean;
}

export type M3EPeopleLayout = 'scroll' | 'row' | 'list';
export type M3EPeopleSize = 'default' | 'compact';

export interface M3EPeopleItemConfig {
  /** Home Assistant person.* or device_tracker.* entity ID */
  entity: string;
  /** Optional custom display name (defaults to entity friendly_name) */
  name?: string;
  /** Optional custom MDI icon override (used instead of entity_picture if set) */
  icon?: string;
  /** Optional custom image URL override (defaults to entity.attributes.entity_picture) */
  image?: string;
  /** Optional tap action: popup (full-bleed map if GPS available, default), more-info, navigate, none */
  tap_action?: 'popup' | 'more-info' | 'navigate' | 'none';
  /** Target path / Bubble hash / script.* when tap_action is navigate */
  navigation_path?: string;
  /** Optional bottom action button label inside the full-bleed map popup */
  popup_action_label?: string;
  /** Optional bottom action button MDI icon (e.g. mdi:cellphone-sound) */
  popup_action_icon?: string;
  /** Optional entity to trigger on bottom button press (button.*, input_button.*, script.*, scene.*, switch.*, etc.) */
  popup_action_entity?: string;
  /** Optional custom HA service (domain.service) to call on bottom button press */
  popup_action_service?: string;
  /** Optional service payload data when popup_action_service is set */
  popup_action_data?: Record<string, unknown>;
  /** Optional navigation path / #hash when bottom button is pressed */
  popup_action_navigation?: string;
  /** Optional per-person M3 badge override */
  badge?: import('../utils/badge-engine').M3eBadgeConfig;
}

export interface M3EPeopleCardConfig extends LovelaceCardConfig {
  /** Ordered list of people to display */
  items: M3EPeopleItemConfig[];
  /** Layout mode: scroll (horizontal scrollable like At a Glance), row (no scroll, fills full row), list (vertical full-width list) */
  layout?: M3EPeopleLayout;
  /** Visual size: default (46px avatar) or compact (36px avatar) */
  size?: M3EPeopleSize;
  /** Transparent background blending with dashboard (default: true). Set false to wrap in ha-card surface. */
  transparent?: boolean;
  /** Show subtle M3 presence indicator ring/dot when person is Home (default: true) */
  show_presence_indicator?: boolean;
  /** Optional card-level default M3 badge for all people (overridable per person) */
  badge?: import('../utils/badge-engine').M3eBadgeConfig;
  popup_fullscreen?: boolean;
  header?: M3EPopupHeaderConfig;
}

export interface M3EThermostatCardConfig extends LovelaceCardConfig {
  /** Home Assistant climate.* entity ID */
  entity: string;
  /** Optional custom name override */
  name?: string;
  /** Optional custom outdoor temperature sensor (forwarded to the Climate popup) */
  outdoor_entity?: string;
  /** Optional temperature step override (defaults to entity target_temp_step or 0.5) */
  step?: number;
}

export interface M3EStackItemConfig {
  /** Home Assistant entity ID (sensor.*, climate.*, etc.) */
  entity: string;
  /** Optional custom row label (defaults to entity friendly_name) */
  name?: string;
  /** Optional attribute to display instead of entity state (for climate.* defaults to current_temperature) */
  attribute?: string;
}

export interface M3EStackCardConfig extends LovelaceCardConfig {
  /** Header title on the top-left (e.g. "Indoor temperatures") */
  title?: string;
  /** Optional custom MDI icon on the top-left (empty = Google Home outlined house) */
  icon?: string;
  /** Show unit_of_measurement next to values (default: false to match Google Home clean numbers) */
  show_unit?: boolean;
  /** Ordered list of sensors/entities to compare */
  items: M3EStackItemConfig[];
}

export interface M3EMediaBarCardConfig extends LovelaceCardConfig {
  /** Primary media_player.* entity ID */
  entity: string;
  /** Optional additional media_player.* entities (auto-switches to active playing player & selectable via Cast button) */
  entities?: string[];
  /** Optional custom title override (defaults to active player's friendly_name) */
  name?: string;
  /** Show Cast / Output selector button (default: true when sources or multiple players are available) */
  show_cast?: boolean;
  /** Hide the footer bar when player is off/idle/unavailable (default: false) */
  hide_when_inactive?: boolean;
  /** Tap action on the bar body: popup (default M3E Now Playing), more-info, or none */
  tap_action?: 'popup' | 'more-info' | 'none';
  popup_fullscreen?: boolean;
  header?: M3EPopupHeaderConfig;
}

export type M3EProgressStyle = 'flat' | 'wavy';

export interface M3EMediaPlayerCardConfig extends LovelaceCardConfig {
  /** Home Assistant media_player.* entity ID */
  entity: string;
  /** Optional progress bar style: 'wavy' (M3 Expressive default) or 'flat' */
  progress_style?: M3EProgressStyle;
  /** Optional additional media_player.* entities selectable from the Cast sheet */
  entities?: string[];
  /** Optional custom name override */
  name?: string;
  /** Extract dynamic Material 3 Expressive colors from entity_picture artwork (default: true) */
  dynamic_color?: boolean;
  /** Show the device/output chip in the top-right corner (default: true) */
  show_device_chip?: boolean;
  /** Tap action on the card background: popup (default M3E Now Playing), more-info, or none */
  tap_action?: 'popup' | 'more-info' | 'none';
  popup_fullscreen?: boolean;
  header?: M3EPopupHeaderConfig;
}

export interface M3ELightControlCardConfig extends LovelaceCardConfig {
  /** Optional list of light entities/groups. Leave empty to control ALL lights in Home Assistant. */
  entities?: string[];
  label_on?: string;
  label_off?: string;
  /** Use Material You theme primary-container instead of Google Home warm amber (default: false) */
  use_theme_color?: boolean;
}

export interface M3ELightGroupCardConfig extends LovelaceCardConfig {
  /** Home Assistant light group entity (exposing attributes.entity_id) */
  entity: string;
  name?: EntityNameConfig;
  icon?: string;
  /** Hide the secondary state line on the tile (default: false) */
  hide_state?: boolean;
  /** Use Home Assistant's native entity icon (ha-state-icon) instead of the default Google Home SVG */
  use_entity_icon?: boolean;
  /** Optional anti-accidental tap confirmation config */
  confirm_toggle?: {
    mode?: 'never' | 'always' | 'turn_off' | 'turn_on';
    title?: string;
    message?: string;
  };
  /** Native Home Assistant state content selector */
  state_content?: StateContentConfig;
  /** Start expanded by default (default: false) */
  expanded?: boolean;
  /** Compact half-width tile (6 cols) where the chevron opens a 2-column popup instead of expanding inline (default: false) */
  compact?: boolean;
  /** Use the group/light real color when ON (default: true) */
  use_light_color?: boolean;
  /** Card shape style for the group header & child tiles */
  card_style?: M3ECardStyle;
  popup_fullscreen?: boolean;
  header?: M3EPopupHeaderConfig;
}

export interface M3ESceneCardConfig extends LovelaceCardConfig {
  entity: string;
  name?: EntityNameConfig;
  /** Hide the secondary state/subtitle line on the tile (default: false) */
  hide_state?: boolean;
  /** Show the trailing right chevron when the card has a tap action (default: true) */
  show_chevron?: boolean;
  /** Optional Alert Mode tonal highlight & pulse rule */
  alert?: import('../utils/alert-mode').M3eAlertModeConfig;
  /** Optional media player progress bar style: 'wavy' (default) or 'flat' */
  progress_style?: M3EProgressStyle;
  /** Optional M3E slider configuration (style, ticks, value indicator, custom range & paired max entity) */
  slider_style?: 'auto' | 'standard' | 'expressive';
  slider_ticks?: 'auto' | 'always' | 'never';
  slider_value_label?: boolean;
  slider_min?: number;
  slider_max?: number;
  slider_step?: number;
  slider_max_entity?: string;
  /** Use Home Assistant's native entity icon (ha-state-icon) instead of the default Google Home SVG */
  use_entity_icon?: boolean;
  /** Optional anti-accidental tap confirmation config */
  confirm_toggle?: {
    mode?: 'never' | 'always' | 'turn_off' | 'turn_on';
    title?: string;
    message?: string;
  };
  /** Native Home Assistant state content selector */
  state_content?: StateContentConfig;
  /** Optional resting subtitle (leave empty for clean centered title) */
  subtitle?: string;
  /** Optional custom MDI icon (empty = standard Google Home outline -> filled sparkles) */
  icon?: string;
  /** Optional accent color role during activation (default: primary) */
  accent?: 'primary' | 'secondary' | 'tertiary';
  /** Material 3 Expressive tile shape style */
  card_style?: M3ECardStyle;
}

export interface M3EToggleCardConfig extends LovelaceCardConfig {
  entity: string;
  name?: EntityNameConfig;
  icon_on?: string;
  icon_off?: string;
  label_on?: string;
  label_off?: string;
  /** Hide the secondary state line on the tile (default: false) */
  hide_state?: boolean;
  /** Use Home Assistant's native entity icon (ha-state-icon) instead of the default Google Home SVG */
  use_entity_icon?: boolean;
  /** Optional anti-accidental tap confirmation config */
  confirm_toggle?: {
    mode?: 'never' | 'always' | 'turn_off' | 'turn_on';
    title?: string;
    message?: string;
  };
  /** Native Home Assistant state content selector */
  state_content?: StateContentConfig;
  /** Action on long-press: open M3E popup (default), native HA more-info, navigate/Bubble/Browser Mod, or none */
  hold_action?: M3EHoldAction;
  /** Dashboard path (/lovelace/...), Bubble Card hash (#popup), or script.* / browser_mod.* service */
  navigation_path?: string;
  /** Material 3 Expressive tile shape style */
  card_style?: M3ECardStyle;
  /** Native Home Assistant & HACS Card Features rendered in a sub-row */
  features?: LovelaceCardFeatureConfig[];
  /** Position of Card Features: bottom (stacked sub-row) or inline */
  features_position?: M3EFeaturesPosition;
  popup_fullscreen?: boolean;
  header?: M3EPopupHeaderConfig;
  show_device_selectors?: boolean;
  show_device_entities?: boolean;
  /** @deprecated Use show_device_selectors */
  auto_device_selectors?: boolean;
}

export type M3ESettingButtonVariant = 'primary' | 'surface';

export interface M3ESettingButtonCardConfig extends LovelaceCardConfig {
  entity: string;
  name?: EntityNameConfig;
  variant?: M3ESettingButtonVariant;
}

export interface M3ERemoteButtonsConfig {
  dpad_up?: string;
  dpad_down?: string;
  dpad_left?: string;
  dpad_right?: string;
  dpad_center?: string;
  back?: string;
  home?: string;
  assist?: string;
  volume_up?: string;
  volume_down?: string;
  mute?: string;
  unmute?: string;
  power_on?: string;
  power_off?: string;
  play?: string;
  pause?: string;
  prev?: string;
  next?: string;
  ch_up?: string;
  ch_down?: string;
}

export type M3ERemoteCustomActionType =
  | 'player'
  | 'entity'
  | 'remote_command'
  | 'ir_command'
  | 'source';

export interface M3ERemoteCustomSegment {
  label: string;
  icon?: string;
  action_type?: M3ERemoteCustomActionType;
  player_action?: keyof M3ERemoteButtonsConfig;
  entity?: string;
  remote_entity?: string;
  entity_action?: 'auto' | 'toggle' | 'turn_on' | 'turn_off' | 'select_option';
  value?: string;
  command?: string;
  device?: string;
  active_state?: string;
}

export interface M3ERemoteCustomControl {
  type: 'button' | 'segmented' | 'selector';
  label?: string;
  icon?: string;
  action_type?: M3ERemoteCustomActionType;
  player_action?: keyof M3ERemoteButtonsConfig;
  entity?: string;
  remote_entity?: string;
  entity_action?: 'auto' | 'toggle' | 'turn_on' | 'turn_off' | 'select_option';
  value?: string;
  command?: string;
  device?: string;
  state_entity?: string;
  active_state?: string;
  /** For type === 'selector': which attribute supplies the option list */
  selector_attribute?: 'auto' | 'options' | 'source_list' | 'sound_mode_list';
  segments?: M3ERemoteCustomSegment[];
}

export interface M3EPopupCardConfig extends LovelaceCardConfig {
  /** Trigger hash or HA navigation path (e.g. "#soggiorno" or "/lovelace/soggiorno") */
  hash: string;
  /** Optional custom title (if omitted, automatically uses entity's friendly_name) */
  name?: EntityNameConfig;
  /** Optional entity linked to the left header action button and/or title */
  entity?: string;
  /** Optional custom MDI icon for the left header button */
  icon?: string;
  /** Use HA's native entity icon on the left header button */
  use_entity_icon?: boolean;
  /** Show the left header action button when an entity is configured (default: true) */
  show_header_button?: boolean;
  /** Show the entity state subtitle under the title (default: true when entity is set) */
  show_state?: boolean;
  /** Cards rendered inside the popup body (standalone mode; also works as first card of a vertical-stack) */
  cards?: LovelaceCardConfig[];
  /** Open popup in fullscreen mode (enables large / fullscreen_tonal header formats) */
  fullscreen?: boolean;
  /** Unified first-level popup header customization */
  header?: M3EPopupHeaderConfig;
}

export interface M3ETabItemConfig {
  title: string;
  icon?: string;
  cards?: LovelaceCardConfig[];
}

export interface M3ETabsCardConfig extends LovelaceCardConfig {
  /** Up to 4 customizable tabs, each hosting its own 12-column grid of Lovelace cards */
  tabs: M3ETabItemConfig[];
  /** Horizontal alignment of the flat tab pills: center (default), start, or end */
  tabs_alignment?: 'center' | 'start' | 'end';
  /** Default active tab index (0..3) */
  default_tab?: number;
  /** Remember last selected tab in localStorage */
  remember_tab?: boolean;
}

export interface M3ERemoteButtonConfig {
  name?: string;
  icon?: string;
  command?: string;
  entity?: string;
}

export interface M3ERemoteToggleConfig {
  name?: string;
  entity?: string;
  on_label?: string;
  off_label?: string;
  on_command?: string;
  off_command?: string;
}

export interface M3ERemoteSelectorConfig {
  entity: string;
  name?: string;
  icon?: string;
}

export interface M3ERemoteCardConfig extends LovelaceCardConfig {
  entity: string;
  media_player_entity?: string;
  status_entity?: string;
  name?: EntityNameConfig;
  icon?: string;
  use_entity_icon?: boolean;
  /** Navigation pad mode: 'touchpad' (Google Home gesture pad) or 'dpad' (4-way buttons) */
  pad_mode?: 'touchpad' | 'dpad';
  show_touchpad?: boolean;
  show_volume?: boolean;
  show_essentials?: boolean;
  show_transport?: boolean;
  show_channels?: boolean;
  show_source?: boolean;
  show_source_chips?: boolean;
  show_media_controls?: boolean;
  show_channel_rocker?: boolean;
  show_assistant?: boolean;
  show_power?: boolean;
  /** Bypass Material You Utilities card surface and render with transparent background (default: false) */
  transparent?: boolean;
  /** Optional separate remote / media_player entity to transmit commands (e.g. IR blaster) */
  remote_entity?: string;
  remote_device?: string;
  remote_buttons?: M3ERemoteButtonsConfig;
  /** Custom native M3 buttons & segmented pills rendered at the bottom */
  remote_custom_controls?: M3ERemoteCustomControl[];
  extra_buttons?: M3ERemoteButtonConfig[];
  toggles?: M3ERemoteToggleConfig[];
  selectors?: Array<string | M3ERemoteSelectorConfig>;
  show_device_selectors?: boolean;
  /** @deprecated Use show_device_selectors */
  auto_device_selectors?: boolean;
}

export type M3EStatusBadgeStyle = 'glance' | 'glance_icon' | 'split' | 'dot' | 'alert';

export interface M3EStatusBadgeConfig extends LovelaceCardConfig {
  entity: string;
  badge_style?: M3EStatusBadgeStyle;
  confirm_toggle?: {
    mode?: 'never' | 'always' | 'turn_off' | 'turn_on';
    title?: string;
    message?: string;
  };
  name?: EntityNameConfig;
  icon?: string;
  use_entity_icon?: boolean;
  hide_state?: boolean;
  state_content?: StateContentConfig;
  active_state?: string;
  alert_color?: boolean;
  /** Optional custom base color (RGB tuple or HEX), harmonized through the Material 3 tonal system */
  base_color?: [number, number, number] | string;
  /** Optional custom alert color (RGB tuple or HEX), harmonized through the Material 3 tonal system */
  alert_custom_color?: [number, number, number] | string;
  /** Optional attribute on the same entity to watch for Alert mode (empty = main entity state) */
  alert_attribute?: string;
  /** Alert condition operator: equals, not_equals, above, below, or changed */
  alert_operator?: 'equals' | 'not_equals' | 'above' | 'below' | 'changed';
  /** Target state/attribute value(s) (comma-separated) or numeric threshold for Alert mode */
  alert_value?: string;
  tap_action?: 'popup' | 'more-info' | 'toggle' | 'navigate' | 'none';
  navigation_path?: string;
  /** Enable Material 3 Expressive progress fill / ring on the badge */
  progress_enabled?: boolean;
  /** Optional entity supplying the current progress value (e.g. history_stats, battery, timer; defaults to primary entity) */
  progress_entity?: string;
  /** Entity providing the start / minimum value (number, counter, date, timestamp, input_datetime) */
  progress_start_entity?: string;
  /** Static start / minimum value (number, HH:MM, ISO date, or "now") */
  progress_start_value?: string | number;
  /** Use current time ("now") as the start reference for alarms / remaining time / countdowns */
  progress_start_now?: boolean;
  /** Use the entity's last_changed timestamp (when it turned on/active) as start reference up to the end timestamp */
  progress_start_last_changed?: boolean;
  /** Entity providing the end / maximum value (number, counter, date, timestamp, input_datetime, timer) */
  progress_end_entity?: string;
  /** Static end / maximum value (number, HH:MM, ISO date, or max minutes for remaining time) */
  progress_end_value?: string | number;
  /** Invert progress bar direction (100% -> 0% instead of 0% -> 100%) */
  progress_invert?: boolean;
  /** Append/show percentage in the badge value */
  progress_show_percent?: boolean;
  /** Display the state of `progress_entity` in the badge value instead of the primary entity's state */
  progress_show_entity_state?: boolean;
  /** Shared popup configuration (1:1 parity with M3EStatusCardConfig) */
  popup_type?: M3EStatusPopupType;
  progress_style?: M3EProgressStyle;
  slider_style?: 'auto' | 'standard' | 'expressive';
  slider_ticks?: 'auto' | 'always' | 'never';
  slider_value_label?: boolean;
  slider_min?: number;
  slider_max?: number;
  slider_step?: number;
  slider_max_entity?: string;
  popup_fullscreen?: boolean;
  header?: M3EPopupHeaderConfig;
  popup_header?: M3EPopupHeaderConfig;
  custom_popup?: Record<string, unknown>;
  extra_entities?: string[];
  secondary_entity?: string;
  status_entity?: string;
  door_sensor_entity?: string;
  outdoor_entity?: string;
  remote_entity?: string;
  remote_device?: string;
  remote_config?: Record<string, unknown>;
  option_icons?: Array<{ option: string; icon: string }>;
  dynamic_icon?: import('../utils/dynamic-icon-paths').M3eDynamicIconConfig;
  /** Shared Optional popup toggles (opt-in, default false) */
  show_device_selectors?: boolean;
  auto_device_selectors?: boolean;
  show_device_entities?: boolean;
  show_env_charts?: boolean;
  show_battery_chart?: boolean;
  show_history_bar?: boolean;
}

export interface M3ECustomPopupSelectorItem {
  entity: string;
  name?: string;
}

export interface M3ECustomPopupIrItem {
  label: string;
  command: string;
}

export interface M3ECustomPopupConfig {
  /** Shared IR remote entity & device for custom IR commands across sections */
  remote_entity?: string;
  remote_device?: string;

  // 1. Start & Stop
  show_start_stop?: boolean;
  start_stop_entity?: string;
  start_stop_on_entity?: string;
  start_stop_on_service?: string;
  start_stop_on_ir?: string;
  start_stop_off_entity?: string;
  start_stop_off_service?: string;
  start_stop_off_ir?: string;
  start_label?: string;
  stop_label?: string;

  // 2. Volume (Slider or Up/Down Rocker)
  show_volume?: boolean;
  volume_mode?: 'slider' | 'buttons';
  volume_entity?: string;
  volume_name?: string;
  volume_icon?: string;
  volume_up_entity?: string;
  volume_up_service?: string;
  volume_up_ir?: string;
  volume_down_entity?: string;
  volume_down_service?: string;
  volume_down_ir?: string;

  // 3. Mute / Custom Action Pill
  show_mute?: boolean;
  mute_label?: string;
  mute_active_label?: string;
  mute_icon?: string;
  mute_mode?: 'toggle' | 'on' | 'off' | 'action';
  mute_entity?: string;
  mute_service?: string;
  mute_ir?: string;

  // 4. Status Text
  show_state?: boolean;
  state_entity?: string;
  state_attribute?: string;
  state_prefix?: string;

  // 5. On / Off Segmented Control
  show_on_off?: boolean;
  power_entity?: string;
  on_label?: string;
  off_label?: string;
  on_entity?: string;
  on_service?: string;
  on_ir?: string;
  off_entity?: string;
  off_service?: string;
  off_ir?: string;

  // 6. Media Transport Controls
  show_player?: boolean;
  media_player_entity?: string;
  prev_entity?: string;
  prev_service?: string;
  prev_ir?: string;
  play_entity?: string;
  play_service?: string;
  play_ir?: string;
  pause_entity?: string;
  pause_service?: string;
  pause_ir?: string;
  next_entity?: string;
  next_service?: string;
  next_ir?: string;

  // 7. Single App / Scene / IR Selector
  show_single_selector?: boolean;
  single_selector_name?: string;
  single_selector_mode?: 'entity' | 'scenes' | 'ir_commands';
  single_selector_entity?: string;
  single_selector_scenes?: string[];
  single_selector_ir_items?: M3ECustomPopupIrItem[];

  // 8. Multiple Selectors Grid (max 2 per row)
  show_selectors?: boolean;
  selectors?: M3ECustomPopupSelectorItem[];
}

export interface M3EStatusCardConfig extends LovelaceCardConfig {
  entity: string;
  name?: EntityNameConfig;
  /** Show the entity's artwork/entity_picture on the left side (1:1 max, dissolving smoothly into the card) instead of the icon */
  show_entity_picture?: boolean;
  /** Hide the secondary state/subtitle line on the tile (default: false) */
  hide_state?: boolean;
  /** Show the trailing right chevron when the card has a tap action (default: true) */
  show_chevron?: boolean;
  /** Optional Alert Mode tonal highlight & pulse rule */
  alert?: import('../utils/alert-mode').M3eAlertModeConfig;
  /** Optional media player progress bar style: 'wavy' (default) or 'flat' */
  progress_style?: M3EProgressStyle;
  /** Optional M3E slider configuration (style, ticks, value indicator, custom range & paired max entity) */
  slider_style?: 'auto' | 'standard' | 'expressive';
  slider_ticks?: 'auto' | 'always' | 'never';
  slider_value_label?: boolean;
  slider_min?: number;
  slider_max?: number;
  slider_step?: number;
  slider_max_entity?: string;
  /** Use Home Assistant's native entity icon (ha-state-icon) instead of the default Google Home SVG */
  use_entity_icon?: boolean;
  /** Native Home Assistant state content selector (state, last_changed, or entity attributes) */
  state_content?: StateContentConfig;
  /** Optional linked entity used to determine active/inactive status (e.g. smart plug or ping sensor for a remote) */
  status_entity?: string;
  /** Icon shown when the entity is in an active state */
  icon_active?: string;
  /** Icon shown when the entity is in an inactive state */
  icon_inactive?: string;
  /** Custom icons mapped to specific selector/scene options */
  option_icons?: M3EOptionIconConfig[];
  /** Comma-separated state values treated as active (e.g. "on,home,detected,playing,heat,cool") */
  active_state?: string;
  /** Optional custom label when active (e.g. "Motion", "In casa") */
  label_active?: string;
  /** Optional custom label when inactive (e.g. "No motion", "Fuori") */
  label_inactive?: string;
  /** Optional anti-accidental tap confirmation config */
  confirm_toggle?: {
    mode?: 'never' | 'always' | 'turn_off' | 'turn_on';
    title?: string;
    message?: string;
  };
  /** Optional single icon override for non-binary entities */
  icon?: string;
  /** Optional Jinja2 template rendered via Home Assistant WebSocket as card subtitle */
  subtitle_template?: string;
  /** Optional entity whose state/attribute is displayed as the card subtitle (e.g. next alarm sensor on Night Mode card) */
  subtitle_entity?: string;
  /** Optional attribute name to display as the card subtitle (reads from subtitle_entity if set, otherwise primary entity) */
  subtitle_attribute?: string;
  /** Optional text prefix before the custom subtitle value */
  subtitle_prefix?: string;
  /** Optional text suffix after the custom subtitle value */
  subtitle_suffix?: string;
  /** Timestamp / value display format: auto (HH:MM for ISO timestamps), relative (Tra 5h 40m), time (HH:MM), datetime (Oggi HH:MM), raw */
  subtitle_format?: M3ESubtitleFormat;
  /** When to show the custom subtitle/attribute: both (always), on (only when active), off (only when inactive) */
  subtitle_visibility?: M3ESubtitleVisibility;
  /** @deprecated Use subtitle_visibility: 'on' */
  subtitle_only_when_active?: boolean;
  /** Popup screen variant to open on tap/hold */
  popup_type?: M3EStatusPopupType;
  /** Optional secondary telemetry entity (auto-discovered from same device_id if omitted) */
  secondary_entity?: string;
  /** Optional list of additional entities (up to 10) displayed as clickable telemetry pills in the popup */
  extra_entities?: string[];
  /** Optional outdoor temperature entity (for climate popup telemetry) */
  outdoor_entity?: string;
  /** Primary tap behavior: open popup (default), toggle, navigate/Bubble/Browser Mod, more-info, or none */
  tap_action?: M3ETapAction;
  /** Action on long-press: open M3E popup (default), native HA more-info, navigate/Bubble/Browser Mod, or none */
  hold_action?: M3EHoldAction;
  /** Dashboard path (/lovelace/...), Bubble Card hash (#popup), or script.* / browser_mod.* service */
  navigation_path?: string;
  /** Optional separate remote / media_player entity to transmit commands (e.g. IR blaster) */
  remote_entity?: string;
  /** Optional target device ID for multi-device remote transmitters (remote.send_command device parameter) */
  remote_device?: string;
  /** Show touchpad & Back/Home/Assist navigation buttons in Remote popup (auto-hidden when primary entity has no media_player) */
  remote_show_nav?: boolean;
  /** Optional manual button entity IDs (button/script) or remote command names for Remote popup */
  remote_buttons?: M3ERemoteButtonsConfig;
  /** Optional custom native M3 buttons & segmented pills at the bottom of Remote popup */
  remote_custom_controls?: M3ERemoteCustomControl[];
  /** Full embedded Remote Card configuration (synced with m3e-remote-card) */
  remote_config?: Record<string, unknown>;
  /** Modular custom popup configuration for popup_type === 'custom' */
  custom_popup?: M3ECustomPopupConfig;
  /** Optional linked door/window binary_sensor for Lock popup (keeps unlocked until closed) */
  door_sensor_entity?: string;
  /** Action for "Media & Controls" button in Media popup: popup (default M3E Now Playing) or more-info (native HA) */
  media_controls_action?: 'popup' | 'more-info';
  /** Native Home Assistant & HACS Card Features rendered in a sub-row */
  features?: LovelaceCardFeatureConfig[];
  /** Position of Card Features: bottom (stacked sub-row) or inline */
  features_position?: M3EFeaturesPosition;
  /** History window in hours for the Timeline Track in the sensor popup (default: 24, range 1-168) */
  timeline_hours?: number;
  /** Track thickness in pixels for the Timeline Track in the sensor popup (default: 14, range 8-24) */
  timeline_track_height?: number;
  /** Show time axis labels under the Timeline Track in the sensor popup (default: true) */
  timeline_show_time_axis?: boolean;
  /** Optional individual plant sensor overrides when popup_type is 'plant' */
  moisture_entity?: string;
  illuminance_entity?: string;
  temperature_entity?: string;
  humidity_entity?: string;
  conductivity_entity?: string;
  dli_entity?: string;
  vpd_entity?: string;
  battery_entity?: string;
  show_history?: boolean;
  popup_fullscreen?: boolean;
  header?: M3EPopupHeaderConfig;
  show_device_selectors?: boolean;
  show_device_entities?: boolean;
  show_env_charts?: boolean;
  show_battery_chart?: boolean;
  show_history_bar?: boolean;
  /** @deprecated Use show_device_selectors */
  auto_device_selectors?: boolean;
}

export interface M3EHistoryCardConfig extends LovelaceCardConfig {
  entity: string;
  entities?: string[];
  name?: EntityNameConfig;
  transparent?: boolean;
  compact?: boolean;
  chart_style?: 'bar' | 'line' | 'battery';
  default_range?: 'W' | 'M';
  aggregation?: 'auto' | 'avg' | 'sum' | 'max';
  bar_color?: [number, number, number] | string;
  accent_color?: [number, number, number] | string;
  metric_label?: string;
  collapsible_legend?: boolean;
  show_env_charts?: boolean;
  show_battery_chart?: boolean;
}

export type M3EGalleryCarouselLayout = 'multi_browse' | 'hero' | 'center_hero' | 'uncontained';
export type M3EGalleryActionMode =
  | 'cast'
  | 'frame_select'
  | 'frame_upload'
  | 'custom'
  | 'none';

export interface M3EGalleryFolderConfig {
  name?: string;
  sensor?: string;
  folder_sensor?: string;
  folder?: string;
  image_list?: Array<string | Record<string, unknown>>;
}

export interface M3ETimerCardConfig extends LovelaceCardConfig {
  /** Optional primary timer entity (timer.*, Alexa sensor.*_next_timer, Google Home sensor.*_timers, Assist sensor/satellite) */
  entity?: string;
  /** Optional additional timer entities to monitor */
  entities?: string[];
  /** Automatically discover active timers across HA timers, Voice Assist, Alexa Media Player, and Google Home */
  auto_detect?: boolean;
  /** Include native Home Assistant timer.* entities in auto-detect (default: true) */
  include_ha_timers?: boolean;
  /** Include Home Assistant Voice Assistant / Assist Satellite timers in auto-detect (default: true) */
  include_voice_assist?: boolean;
  /** Include Alexa Media Player next_timer sensors in auto-detect (default: true) */
  include_alexa?: boolean;
  /** Include Google Home timers sensors in auto-detect (default: true) */
  include_google_home?: boolean;
  /** Optional custom card title */
  name?: string;
  /** Optional custom MDI icon */
  icon?: string;
  /** Tap action on card body: 'popup' (default), 'more-info', 'toggle', 'none' */
  tap_action?: 'popup' | 'more-info' | 'toggle' | 'none';
  /** Wide card press scale variant */
  wide?: boolean;
  /** Custom action button label (for Alexa / Google Home / Voice timers without native cancel, or custom override) */
  custom_action_label?: string;
  /** Custom action button MDI icon */
  custom_action_icon?: string;
  /** M3 Progress indicator style: 'wavy' (M3 Expressive, default) or 'flat' (M3 Standard) */
  progress_style?: 'wavy' | 'flat';
  /** Card size preset: 'small' | 'medium' (default) | 'large' */
  size?: 'small' | 'medium' | 'large';
  /** Custom action entity (script.*, button.*, input_button.*, automation.*, scene.*, switch.*) */
  custom_action_entity?: string;
  /** Custom HA service (domain.service) to invoke */
  custom_action_service?: string;
  /** Optional service data payload (supports {{entity_id}}, {{timer_name}}, {{device_name}}) */
  custom_action_data?: Record<string, unknown>;
  popup_fullscreen?: boolean;
  header?: M3EPopupHeaderConfig;
}

export interface M3ETransitLineEntry {
  entity: string;
  line?: string;
  color?: string;
  positions_url?: string;
  route_url?: string;
}

export interface M3ETransitStopEntry {
  /** GTFS2 local stop / vicinity sensor entity ID */
  entity: string;
  /** Optional custom stop display name */
  name?: string;
  /** Whether this stop starts collapsed in the Stops tab (default: false) */
  collapsed?: boolean;
}

export interface M3ETransitTripConfig {
  from: string;
  to: string;
  name?: string;
  destination_color?: string;
}

export interface M3ETransitCardConfig extends LovelaceCardConfig {
  /** GTFS2 line entries (entity IDs or objects with custom line/color/GeoJSON URLs) */
  lines?: Array<string | M3ETransitLineEntry>;
  /** Up to 5 GTFS2 local stop / vicinity sensor entries for the Stops tab */
  stops?: Array<string | M3ETransitStopEntry>;
  /** Shorthand list of GTFS2 / GTFS Realtime sensor entities */
  entities?: string[];
  /** Optional single entity shorthand */
  entity?: string;
  /** Optional configured direct or 1-transfer journeys */
  trips?: Array<[string, string] | M3ETransitTripConfig>;
  /** Optional place alias map for stop name normalization & transfer matching */
  places?: Record<string, string[]>;
  /** Optional custom HA ui_color name or HEX color per line number (affects ONLY line badge, map dots/route, and journey stops rail) */
  line_colors?: Record<string, string>;
  /** Optional GeoJSON URL for live vehicle positions (e.g. /local/gtfs2/positions.json) */
  positions_url?: string;
  /** Optional GeoJSON URL for route shapes & stops (e.g. /local/gtfs2/routes.json) */
  route_url?: string;
  /** Optional custom card title (alias: name) */
  title?: string;
  /** Optional custom stop title (backward-compatible alias for title) */
  name?: string;
  /** Optional custom MDI icon */
  icon?: string;
  /** Maximum upcoming departures to display (default: 4) */
  max_departures?: number;
  /** Maximum transfer wait minutes for chained journeys (default: 120) */
  max_transfer_wait?: number;
  /** Maximum transfers allowed when planning custom trips (default: 3) */
  max_changes?: number;
  /** Show arrival time & trip duration when available (default: true) */
  show_duration?: boolean;
  /** Show recently departed trips by default (default: false) */
  show_previous?: boolean;
  /** Show Live Map button in card header (default: true) */
  show_map?: boolean;
  /** Show transport mode icons on filter chips (default: true) */
  mode_icons?: boolean;
  /** Wide card press scale variant (default: true) */
  wide?: boolean;
  /** Optional transparent background bypassing Material You Utilities card_type (default: false) */
  transparent?: boolean;
  popup_fullscreen?: boolean;
  header?: M3EPopupHeaderConfig;
}

export interface M3ETrainCardConfig extends LovelaceCardConfig {
  /** Primary station / departures sensor (e.g. sensor.mytreno_milano_centrale) */
  entity?: string;
  /** Alias for entity (compatible with mytreno-card YAML `sensor:`) */
  sensor?: string;
  /** Optional separate arrivals sensor */
  arrivals_entity?: string;
  /** Optional custom station title */
  name?: string;
  /** Optional custom subtitle / line name */
  subtitle?: string;
  /** Optional custom MDI icon (default: mdi:train) */
  icon?: string;
  /** Maximum upcoming trains to display (default: 6) */
  max_trains?: number;
  /** Show recently departed/arrived trains by default (default: false) */
  show_departed?: boolean;
  /** Show destination/origin filter chips (default: true) */
  show_filters?: boolean;
  /** Minutes before train departure/arrival to display the alternating blinking railway departure indicator (default: 5, set 0 to disable) */
  imminent_minutes?: number;
  /** Wide card press scale variant (default: true) */
  wide?: boolean;
  /** Optional transparent background bypassing Material You Utilities card_type (default: false) */
  transparent?: boolean;
  popup_fullscreen?: boolean;
  header?: M3EPopupHeaderConfig;
}

export interface M3EAlarmCardConfig extends LovelaceCardConfig {
  /** Optional primary alarm sensor entity (Alexa sensor.*_next_alarm) */
  entity?: string;
  /** Optional additional alarm sensor entities */
  entities?: string[];
  /** Automatically discover all Alexa Media Player alarms (active & disabled) */
  auto_detect?: boolean;
  /** Show disabled/inactive alarms in addition to active ones (default: true) */
  show_disabled?: boolean;
  /** Optional custom title */
  name?: string;
  /** Optional custom icon */
  icon?: string;
  /** Tap action on alarm card: 'popup' (default), 'more-info', 'none' */
  tap_action?: 'popup' | 'more-info' | 'none';
  popup_fullscreen?: boolean;
  header?: M3EPopupHeaderConfig;
}

export interface M3ETimelineCardConfig extends LovelaceCardConfig {
  /** Home Assistant entity ID to visualize as a segmented timeline track */
  entity: string;
  /** Optional custom card title (defaults to entity friendly_name) */
  name?: EntityNameConfig;
  /** Optional custom MDI icon override */
  icon?: string;
  /** Hours of history to show (default: 24) */
  hours_to_show?: number;
  /** Compact single-row density mode (default: false) */
  compact?: boolean;
  /** Track bar thickness in px (default: 14, range 8..24) */
  track_height?: number;
  /** Show compact time labels along the track (default: true) */
  show_time_axis?: boolean;
  /** Show compact active/inactive legend in header (default: true) */
  show_legend?: boolean;
  /** Optional custom active state values (comma-separated or string[]) */
  active_states?: string | string[];
  /** Tap action on card header: 'more-info' (default), 'toggle', 'none' */
  tap_action?: 'more-info' | 'toggle' | 'none';
  /** Optional transparent background bypassing Material You Utilities card_type (default: false) */
  transparent?: boolean;
}

export interface M3ETimelineFeatureConfig {
  type: 'custom:m3e-timeline-feature';
  /** Optional entity override (defaults to parent card entity from context/stateObj) */
  entity?: string;
  /** Hours of history to show (default: 24) */
  hours_to_show?: number;
  /** Track bar thickness in px (default: 12) */
  track_height?: number;
  /** Show compact time labels below the track (default: false) */
  show_time_axis?: boolean;
  /** Optional custom active state values */
  active_states?: string | string[];
}

export interface M3EGalleryActionConfig {
  service?: string;
  perform_action?: string;
  target?: Record<string, unknown>;
  data?: Record<string, unknown>;
}

export interface M3EGalleryCardConfig extends LovelaceCardConfig {
  title?: string;
  /** Folder sensor (e.g. sensor.<tv>_personal or HA folder/template sensor) */
  folder_sensor?: string;
  /** Alias for folder_sensor */
  sensor?: string;
  /** Optional base folder path (/local/... or /config/www/...) */
  folder?: string;
  /** Optional explicit list of multiple folder sources */
  folders?: M3EGalleryFolderConfig[];
  /** Optional static list of image URLs or objects */
  image_list?: Array<string | Record<string, unknown>>;
  /** Group nested file_list paths into selectable subfolders */
  group_by_subfolder?: boolean;
  /** Initial subfolder name/key to display */
  default_folder?: string;
  /** M3 Carousel layout variant (default: multi_browse) */
  carousel_layout?: M3EGalleryCarouselLayout;
  /** Transparent card background (no ha-card surface/shadow/border), matching m3e-history-card */
  transparent?: boolean;
  /** Carousel item height in px (default: 220) */
  height?: number;
  /** Show subtle image title caption on focused/uncontained items */
  show_filename?: boolean;
  /** Primary action mode when clicking the popup CTA button (default: cast) */
  action_mode?: M3EGalleryActionMode;
  /** Target media_player.* entity (Chromecast, Nest Hub, Google TV, Samsung Frame) */
  target_entity?: string;
  /** Alias for Samsung Frame TV entity (backward compatible with folder-gallery-card) */
  frame_tv_entity?: string;
  /** Custom label for the M3 Filled CTA button in the fullscreen preview popup */
  action_label?: string;
  /** Custom HA service action (when action_mode is 'custom' or legacy folder-gallery-card YAML) */
  action?: M3EGalleryActionConfig;
  /** Tap behavior on carousel item: 'popup' (default M3 fullscreen preview) or 'action' (immediate) */
  tap_action?: 'popup' | 'action' | 'none';
  /** Optional SamsungTV Smart server-side thumbnail resize (/api/samsungtv_smart/thumbnail) */
  server_thumbnails?: boolean;
  thumbnail_width?: number;
  /** Pin the current Samsung Frame Art / Cast artwork as the first item in the carousel */
  show_current_artwork?: boolean;
  /** Optional Frame Art sensor / image entity (auto-detected from target_entity if omitted) */
  current_artwork_entity?: string;
  popup_fullscreen?: boolean;
  header?: M3EPopupHeaderConfig;
}

export interface M3ECalendarCardConfig extends LovelaceCardConfig {
  type: 'custom:m3e-calendar-card';
  /** Calendar entities to display (e.g. ['calendar.lavoro', 'calendar.casa']) */
  entities?: string[];
  /** Optional single-calendar fallback */
  entity?: string;
  /** Optional to-do list entities (e.g. ['todo.casa']) with dated items */
  todo_entities?: string[];
  /** Optional datetime / template / Alexa reminder sensor entities */
  sensor_entities?: string[];
  /** Default list grouping mode: 'calendar' (default) or 'chronological' */
  default_view?: 'calendar' | 'chronological';
  /** Date picker display mode: 'full' (default), 'compact' (week strip), or 'hidden' */
  date_picker_mode?: 'full' | 'compact' | 'hidden';
  /** Initial date range span in days starting from today (default: 4) */
  initial_days?: number;
  /** Show '+' create event button in header when at least one calendar supports CREATE_EVENT (default: true) */
  show_create_button?: boolean;
  popup_fullscreen?: boolean;
  header?: M3EPopupHeaderConfig;
}

export interface M3ETodoCardConfig extends LovelaceCardConfig {
  type: 'custom:m3e-todo-card';
  /** Optional custom card title (default: 'Attività' / 'To-do') */
  title?: string;
  /** To-do list entities (e.g. ['todo.spesa', 'todo.casa']). Empty = auto-detect all todo.* */
  entities?: string[];
  /** Optional single-entity fallback */
  entity?: string;
  /** Sort order for active tasks: 'default' (HA order), 'due_date', or 'alphabetical' */
  sort_order?: 'default' | 'due_date' | 'alphabetical';
  /** Show due date badges on items (default: true) */
  show_due?: boolean;
  /** Show item descriptions when present (default: true) */
  show_description?: boolean;
  /** Show '+' button in header to add a new task (default: true) */
  show_add_button?: boolean;
  popup_fullscreen?: boolean;
  /** Legacy YAML compatibility (not exposed in editor) */
  header?: M3EPopupHeaderConfig;
}

export interface M3EMultistateTimelineCardConfig extends LovelaceCardConfig {
  type: 'custom:m3e-multistate-timeline-card';
  entity: string;
  name?: string;
  icon?: string;
  hours_to_show?: number;
  max_items?: number;
  hide_unavailable?: boolean;
  tap_action?: 'popup' | 'more-info' | 'none';
  transparent?: boolean;
}

export type M3ESwipeIndicatorStyle = 'liquid' | 'worm';
export type M3ESwipeIndicatorPosition = 'bottom' | 'top' | 'overlay_bottom' | 'none';
export type M3ESwipeTransitionStyle = 'none' | 'scale' | 'depth';

export interface M3ESwipeCardConfig extends LovelaceCardConfig {
  cards: LovelaceCardConfig[];
  indicator_style?: M3ESwipeIndicatorStyle;
  indicator_position?: M3ESwipeIndicatorPosition;
  transition_style?: M3ESwipeTransitionStyle;
  card_spacing?: number;
  peek?: number;
  start_card?: number;
  auto_height?: boolean;
  reset_after?: number;
  enable_mouse_drag?: boolean;
  state_entity?: string;
  auto_hide_indicator?: boolean;
  auto_hide_delay?: number;
}

export type M3EFindCardMode = 'auto' | 'single' | 'carousel';

export interface M3EFindCardConfig extends LovelaceCardConfig {
  type: 'custom:m3e-find-card';
  mode?: M3EFindCardMode;
  entity?: string;
  entities?: Array<string | { entity: string }>;
  map_height?: number;
  default_zoom?: number;
  interactive_map?: boolean;
  show_ring?: boolean;
  show_history?: boolean;
  show_badges?: boolean;
  popup_header?: M3EPopupHeaderConfig;
}

export type M3ECameraViewMode = 'auto' | 'live' | 'snapshot';
export type M3ECameraAspectRatio = '4/3' | '16/9' | 'auto';

export interface M3ECameraCardConfig extends LovelaceCardConfig {
  type: 'custom:m3e-camera-card';
  entity: string;
  name?: string;
  camera_view?: M3ECameraViewMode;
  aspect_ratio?: M3ECameraAspectRatio;
  event_entities?: string[];
  show_status_pill?: boolean;
  show_expand_button?: boolean;
  popup_header?: M3EPopupHeaderConfig;
  show_timeline?: boolean;
  show_device_selectors?: boolean;
  show_device_entities?: boolean;
  tap_action?: M3ETapAction;
  hold_action?: M3EHoldAction;
}

export type M3EMealieSortOrder = 'none' | 'name' | 'rating' | 'random';

export interface M3EMealieCardConfig extends LovelaceCardConfig {
  type: 'custom:m3e-mealie-card';
  config_entry_id?: string;
  url?: string;
  image_url?: string;
  mealie_group_slug?: string;
  shopping_list_entity?: string;
  default_shopping_list_id?: string;
  result_limit?: number;
  initial_visible?: number;
  sort_by?: M3EMealieSortOrder;
  show_search?: boolean;
  show_import?: boolean;
  show_random?: boolean;
  show_images?: boolean;
  show_times?: boolean;
  show_category_filters?: boolean;
  popup_header?: M3EPopupHeaderConfig;
}
