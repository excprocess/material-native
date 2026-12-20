import type { EntityNameConfig, StateContentConfig } from '../utils/entity-display';

export type M3EHeaderFormat = 'small' | 'large' | 'fullscreen_tonal';

export type M3EHeaderTitleMode = 'auto' | 'entity_name' | 'attribute' | 'template';
export type M3EHeaderSubtitleMode =
  | 'auto'
  | 'state_content'
  | 'attribute'
  | 'text'
  | 'template';

export type M3EHeaderActionShape =
  | 'icon_transparent'
  | 'power'
  | 'power_circle'
  | 'morph_toggle'
  | 'switch'
  | 'filled_circle'
  | 'outlined_circle'
  | 'pill_text'
  | 'extended_pill';

export interface M3ECardInternalAction {
  action: 'card-action';
  card_action: string;
}

export interface M3EHeaderActionConfig {
  id?: string;
  shape: M3EHeaderActionShape;
  icon?: string;
  label?: string;
  aria_label?: string;
  /** Entity used to determine active state for power_circle / morph_toggle / switch */
  state_entity?: string;
  active_states?: string[];
  /** Standard HA Lovelace action config or internal card action */
  tap_action: Record<string, unknown> | M3ECardInternalAction;
  hold_action?: Record<string, unknown> | M3ECardInternalAction;
}

export interface M3EPopupHeaderConfig {
  format?: M3EHeaderFormat;
  title_mode?: M3EHeaderTitleMode;
  title?: EntityNameConfig;
  title_entity?: string;
  title_attribute?: string;
  title_template?: string;
  subtitle_mode?: M3EHeaderSubtitleMode;
  subtitle?: string;
  subtitle_entity?: string;
  subtitle_state_content?: StateContentConfig;
  subtitle_attribute?: string;
  subtitle_template?: string;
  hide_subtitle?: boolean;
  /** undefined = use card/entity default buttons; [] = no buttons */
  actions?: M3EHeaderActionConfig[];
  /** Optional alias for `actions` */
  buttons?: M3EHeaderActionConfig[];
}

export interface M3EHeaderCardActionOption {
  value: string;
  label: string;
  icon?: string;
}

export const WIDE_HEADER_ACTION_SHAPES: ReadonlySet<M3EHeaderActionShape> = new Set([
  'switch',
  'pill_text',
  'extended_pill',
]);

export const STATEFUL_HEADER_ACTION_SHAPES: ReadonlySet<M3EHeaderActionShape> = new Set([
  'power',
  'power_circle',
  'morph_toggle',
  'switch',
]);
