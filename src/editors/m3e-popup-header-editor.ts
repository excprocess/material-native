import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { HomeAssistant } from '../types/home-assistant';
import { resolveDefaultHeaderButtons } from '../utils/header-defaults';
import {
  buildHistoryStyleOptions,
  type M3EHistoryStyle,
} from '../utils/history-style';
import {
  STATEFUL_HEADER_ACTION_SHAPES,
  WIDE_HEADER_ACTION_SHAPES,
  type M3ECardInternalAction,
  type M3EHeaderActionConfig,
  type M3EHeaderActionShape,
  type M3EHeaderCardActionOption,
  type M3EHeaderFormat,
  type M3EHeaderSubtitleMode,
  type M3EHeaderTitleMode,
  type M3EPopupHeaderConfig,
} from '../types/popup-header';

const SHAPE_OPTIONS: Array<{ value: M3EHeaderActionShape; labelIt: string; labelEn: string }> = [
  { value: 'icon_transparent', labelIt: 'Icona trasparente', labelEn: 'Transparent icon' },
  { value: 'power_circle', labelIt: 'Cerchio Power (On/Off)', labelEn: 'Power circle (On/Off)' },
  { value: 'morph_toggle', labelIt: 'Toggle morphing', labelEn: 'Morphing toggle' },
  { value: 'switch', labelIt: 'Switch M3', labelEn: 'M3 Switch' },
  { value: 'filled_circle', labelIt: 'Cerchio pieno', labelEn: 'Filled circle' },
  { value: 'outlined_circle', labelIt: 'Cerchio con bordo', labelEn: 'Outlined circle' },
  { value: 'pill_text', labelIt: 'Pillola testo', labelEn: 'Text pill' },
  { value: 'extended_pill', labelIt: 'Pillola icona + testo', labelEn: 'Extended pill' },
];

const ACTION_TYPES = [
  { value: 'toggle', labelIt: 'Attiva/Disattiva (toggle)', labelEn: 'Toggle' },
  { value: 'm3e-history', labelIt: 'Cronologia M3E', labelEn: 'M3E History' },
  { value: 'm3e-device-selectors', labelIt: 'Selettori Dispositivo M3E', labelEn: 'M3E Device Selectors' },
  { value: 'm3e-entity-popup', labelIt: 'Popup Entità M3E', labelEn: 'M3E Entity Popup' },
  { value: 'm3e-remote', labelIt: 'Telecomando M3E', labelEn: 'M3E Remote' },
  { value: 'm3e-cast', labelIt: 'Cast M3E', labelEn: 'M3E Cast' },
  { value: 'more-info', labelIt: 'Dettagli (more-info)', labelEn: 'More info' },
  { value: 'navigate', labelIt: 'Naviga (navigate)', labelEn: 'Navigate' },
  { value: 'url', labelIt: 'Apri URL', labelEn: 'Open URL' },
  { value: 'perform-action', labelIt: 'Esegui azione / servizio', labelEn: 'Perform action' },
  { value: 'assist', labelIt: 'Assist', labelEn: 'Assist' },
  { value: 'card-action', labelIt: 'Azione interna card', labelEn: 'Card action' },
  { value: 'none', labelIt: 'Nessuna', labelEn: 'None' },
];

type ActionFormRow = {
  shape: M3EHeaderActionShape;
  icon: string;
  label: string;
  aria_label: string;
  state_entity: string;
  tap_action_type: string;
  tap_entity: string;
  tap_history_style: M3EHistoryStyle;
  tap_navigation_path: string;
  tap_url_path: string;
  tap_service: string;
  tap_service_entity: string;
  tap_card_action: string;
  hold_action_type: string;
  hold_entity: string;
  hold_history_style: M3EHistoryStyle;
  hold_navigation_path: string;
  hold_url_path: string;
  hold_service: string;
  hold_service_entity: string;
  hold_card_action: string;
};

@customElement('m3e-popup-header-editor')
export class M3EPopupHeaderEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ attribute: false }) public value?: M3EPopupHeaderConfig;
  @property({ attribute: false })
  public set config(v: M3EPopupHeaderConfig | undefined) {
    this.value = v;
  }
  public get config(): M3EPopupHeaderConfig | undefined {
    return this.value;
  }
  @property({ type: Boolean }) public fullscreen = false;
  @property({ type: Boolean }) public hideDefaultPower = false;
  @property({ type: String }) public entityId?: string;
  @property({ attribute: false }) public defaultActions: M3EHeaderActionConfig[] = [];
  @property({ attribute: false }) public cardActionOptions: M3EHeaderCardActionOption[] = [];

  @state() private _expandedIdx: number | null = null;

  private get _isIt(): boolean {
    return String(this.hass?.language ?? '').toLowerCase().startsWith('it');
  }

  private get _effectiveDefaultActions(): M3EHeaderActionConfig[] {
    return resolveDefaultHeaderButtons(this.hass, this.entityId, this.defaultActions, {
      hidePower: this.hideDefaultPower,
    });
  }

  private get _explicitActions(): M3EHeaderActionConfig[] | undefined {
    return this.value?.actions ?? this.value?.buttons;
  }

  private get _isUsingDefaults(): boolean {
    return this._explicitActions === undefined;
  }

  private get _actions(): M3EHeaderActionConfig[] {
    const explicit = this._explicitActions;
    if (explicit !== undefined) return explicit;
    return this._effectiveDefaultActions;
  }

  private _effectiveTitleMode(cfg: M3EPopupHeaderConfig): M3EHeaderTitleMode {
    if (cfg.title_mode) return cfg.title_mode;
    if (cfg.title_template?.trim()) return 'template';
    if (cfg.title_attribute?.trim()) return 'attribute';
    if (cfg.title !== undefined) return 'entity_name';
    return 'auto';
  }

  private _effectiveSubtitleMode(cfg: M3EPopupHeaderConfig): M3EHeaderSubtitleMode {
    if (cfg.subtitle_mode) return cfg.subtitle_mode;
    if (cfg.subtitle_template?.trim()) return 'template';
    if (cfg.subtitle_attribute?.trim()) return 'attribute';
    if (cfg.subtitle_state_content) return 'state_content';
    if (cfg.subtitle?.trim()) return 'text';
    return 'auto';
  }

  private _emit(next: M3EPopupHeaderConfig): void {
    const clean: M3EPopupHeaderConfig = { ...next };
    if (clean.title === '') delete clean.title;
    if (clean.subtitle === '') delete clean.subtitle;
    if (clean.title_attribute === '') delete clean.title_attribute;
    if (clean.subtitle_attribute === '') delete clean.subtitle_attribute;
    if (clean.title_template === '') delete clean.title_template;
    if (clean.subtitle_template === '') delete clean.subtitle_template;
    if (!clean.title_entity) delete clean.title_entity;
    if (!clean.subtitle_entity) delete clean.subtitle_entity;
    if (!clean.hide_subtitle) delete clean.hide_subtitle;
    this.dispatchEvent(
      new CustomEvent<{ value: M3EPopupHeaderConfig }>('m3e-header-changed', {
        detail: { value: clean },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _updateActions(next: M3EHeaderActionConfig[]): void {
    const nextCfg: M3EPopupHeaderConfig = { ...(this.value ?? {}), actions: next };
    delete nextCfg.buttons;
    this._emit(nextCfg);
  }

  private _cloneActions(): M3EHeaderActionConfig[] {
    return this._actions.map((a) => ({
      ...a,
      tap_action: a.tap_action ? { ...a.tap_action } : { action: 'none' },
      hold_action: a.hold_action ? { ...a.hold_action } : undefined,
    }));
  }

  private _addAction(): void {
    const list = this._cloneActions();
    list.push({
      shape: 'icon_transparent',
      icon: 'mdi:star-outline',
      tap_action: { action: 'toggle' },
    });
    this._expandedIdx = list.length - 1;
    this._updateActions(list);
  }

  private _removeAction(idx: number): void {
    const list = this._cloneActions();
    list.splice(idx, 1);
    if (this._expandedIdx === idx) this._expandedIdx = null;
    else if (this._expandedIdx !== null && this._expandedIdx > idx) this._expandedIdx -= 1;
    this._updateActions(list);
  }

  private _moveAction(idx: number, dir: -1 | 1): void {
    const list = this._cloneActions();
    const target = idx + dir;
    if (target < 0 || target >= list.length) return;
    [list[idx], list[target]] = [list[target], list[idx]];
    this._expandedIdx = target;
    this._updateActions(list);
  }

  private _resetDefaults(): void {
    const next = { ...(this.value ?? {}) };
    delete next.actions;
    delete next.buttons;
    this._expandedIdx = null;
    this._emit(next);
  }

  private _onHeaderFormChanged = (e: CustomEvent<{ value: Record<string, unknown> }>): void => {
    e.stopPropagation();
    const cur = this.value ?? {};
    const v = e.detail.value ?? {};
    const fallbackId = this.entityId || '';

    const titleEntityRaw = typeof v.title_entity === 'string' ? v.title_entity.trim() : '';
    const subtitleEntityRaw = typeof v.subtitle_entity === 'string' ? v.subtitle_entity.trim() : '';

    const next: M3EPopupHeaderConfig = {
      ...cur,
      format: (v.format as M3EHeaderFormat | undefined) ?? cur.format,
      title_mode: (v.title_mode as M3EHeaderTitleMode | undefined) ?? cur.title_mode,
      title: v.title as M3EPopupHeaderConfig['title'],
      title_entity:
        titleEntityRaw && titleEntityRaw !== fallbackId ? titleEntityRaw : undefined,
      title_attribute:
        typeof v.title_attribute === 'string' ? v.title_attribute : cur.title_attribute,
      title_template:
        typeof v.title_template === 'string' ? v.title_template : cur.title_template,
      hide_subtitle: Boolean(v.hide_subtitle),
      subtitle_mode: (v.subtitle_mode as M3EHeaderSubtitleMode | undefined) ?? cur.subtitle_mode,
      subtitle: typeof v.subtitle === 'string' ? v.subtitle : cur.subtitle,
      subtitle_entity:
        subtitleEntityRaw && subtitleEntityRaw !== fallbackId ? subtitleEntityRaw : undefined,
      subtitle_state_content:
        v.subtitle_state_content as M3EPopupHeaderConfig['subtitle_state_content'],
      subtitle_attribute:
        typeof v.subtitle_attribute === 'string' ? v.subtitle_attribute : cur.subtitle_attribute,
      subtitle_template:
        typeof v.subtitle_template === 'string' ? v.subtitle_template : cur.subtitle_template,
    };

    if (next.title_mode !== 'entity_name') delete next.title;
    if (next.title_mode !== 'attribute') delete next.title_attribute;
    if (next.title_mode !== 'template') delete next.title_template;
    if (next.title_mode !== 'entity_name' && next.title_mode !== 'attribute') {
      delete next.title_entity;
    }

    if (next.hide_subtitle) {
      delete next.subtitle_mode;
      delete next.subtitle;
      delete next.subtitle_entity;
      delete next.subtitle_state_content;
      delete next.subtitle_attribute;
      delete next.subtitle_template;
    } else {
      if (next.subtitle_mode !== 'text') delete next.subtitle;
      if (next.subtitle_mode !== 'state_content') delete next.subtitle_state_content;
      if (next.subtitle_mode !== 'attribute') delete next.subtitle_attribute;
      if (next.subtitle_mode !== 'template') delete next.subtitle_template;
      if (next.subtitle_mode !== 'state_content' && next.subtitle_mode !== 'attribute') {
        delete next.subtitle_entity;
      }
    }

    this._emit(next);
  };

  private _computeHeaderLabel = (schema: { name: string }): string => {
    const it = this._isIt;
    const labels: Record<string, string> = {
      format: it ? 'Formato header' : 'Header format',
      title_mode: it ? 'Origine titolo' : 'Title source',
      title_entity: it ? 'Entità titolo (opzionale)' : 'Title entity (optional)',
      title: it ? 'Titolo / Nome entità' : 'Title / Entity name',
      title_attribute: it ? 'Attributo titolo' : 'Title attribute',
      title_template: it ? 'Template titolo (Jinja2)' : 'Title template (Jinja2)',
      hide_subtitle: it ? 'Nascondi sottotitolo' : 'Hide subtitle',
      subtitle_mode: it ? 'Origine sottotitolo' : 'Subtitle source',
      subtitle_entity: it ? 'Entità sottotitolo (opzionale)' : 'Subtitle entity (optional)',
      subtitle_state_content: it ? 'Contenuto stato / attributi' : 'State / attribute content',
      subtitle_attribute: it ? 'Attributo sottotitolo' : 'Subtitle attribute',
      subtitle: it ? 'Testo sottotitolo' : 'Subtitle text',
      subtitle_template: it ? 'Template sottotitolo (Jinja2)' : 'Subtitle template (Jinja2)',
    };
    return labels[schema.name] ?? schema.name;
  };

  private _computeActionLabel = (schema: { name: string }): string => {
    const it = this._isIt;
    const labels: Record<string, string> = {
      shape: it ? 'Forma pulsante' : 'Button shape',
      icon: it ? 'Icona' : 'Icon',
      label: it ? 'Etichetta' : 'Label',
      aria_label: it ? 'Etichetta accessibilità' : 'ARIA label',
      state_entity: it ? 'Entità stato (on/off)' : 'State entity (on/off)',
      tap_action_type: it ? 'Azione tocco (tap)' : 'Tap action',
      tap_entity: it ? 'Entità azione' : 'Action entity',
      tap_history_style: it ? 'Stile cronologia' : 'History style',
      tap_navigation_path: it ? 'Percorso / #hash' : 'Path / #hash',
      tap_url_path: 'URL',
      tap_service: it ? 'Servizio (dominio.azione)' : 'Service (domain.action)',
      tap_service_entity: it ? 'Entità target (opzionale)' : 'Target entity (optional)',
      tap_card_action: it ? 'Azione interna card' : 'Card action',
      hold_action_type: it ? 'Azione pressione lunga (hold)' : 'Hold action',
      hold_entity: it ? 'Entità azione (hold)' : 'Action entity (hold)',
      hold_history_style: it ? 'Stile cronologia (hold)' : 'History style (hold)',
      hold_navigation_path: it ? 'Percorso / #hash (hold)' : 'Path / #hash (hold)',
      hold_url_path: 'URL (hold)',
      hold_service: it ? 'Servizio hold (dominio.azione)' : 'Hold service (domain.action)',
      hold_service_entity: it ? 'Entità target hold (opzionale)' : 'Hold target entity (optional)',
      hold_card_action: it ? 'Azione interna card (hold)' : 'Card action (hold)',
    };
    return labels[schema.name] ?? schema.name;
  };

  private _actionToFormRow(action: M3EHeaderActionConfig): ActionFormRow {
    const tap = (action.tap_action ?? { action: 'none' }) as Record<string, unknown>;
    const hold = (action.hold_action ?? { action: 'none' }) as Record<string, unknown>;
    const tapTarget = (tap.target as Record<string, unknown> | undefined) ?? {};
    const holdTarget = (hold.target as Record<string, unknown> | undefined) ?? {};
    const normType = (raw: unknown) => {
      const s = String(raw ?? 'none');
      return s === 'call-service' ? 'perform-action' : s;
    };
    return {
      shape: action.shape,
      icon: action.icon ?? '',
      label: action.label ?? '',
      aria_label: action.aria_label ?? '',
      state_entity: action.state_entity ?? '',
      tap_action_type: normType(tap.action),
      tap_entity: String(tap.entity ?? ''),
      tap_history_style: (String(tap.history_style ?? action.history_style ?? 'auto') as M3EHistoryStyle),
      tap_navigation_path: String(tap.navigation_path ?? ''),
      tap_url_path: String(tap.url_path ?? ''),
      tap_service: String(tap.perform_action ?? tap.service ?? ''),
      tap_service_entity: typeof tapTarget.entity_id === 'string' ? tapTarget.entity_id : '',
      tap_card_action: String(tap.card_action ?? ''),
      hold_action_type: normType(hold.action),
      hold_entity: String(hold.entity ?? ''),
      hold_history_style: (String(hold.history_style ?? action.hold_history_style ?? 'auto') as M3EHistoryStyle),
      hold_navigation_path: String(hold.navigation_path ?? ''),
      hold_url_path: String(hold.url_path ?? ''),
      hold_service: String(hold.perform_action ?? hold.service ?? ''),
      hold_service_entity: typeof holdTarget.entity_id === 'string' ? holdTarget.entity_id : '',
      hold_card_action: String(hold.card_action ?? ''),
    };
  }

  private _buildActionObject(
    type: string,
    entity: string,
    navPath: string,
    urlPath: string,
    service: string,
    serviceEntity: string,
    cardAction: string,
    prev?: Record<string, unknown>,
    historyStyle?: M3EHistoryStyle,
  ): Record<string, unknown> | M3ECardInternalAction {
    if (type === 'card-action') {
      return { action: 'card-action', card_action: cardAction };
    }
    if (type === 'none' || type === 'assist') {
      return { action: type };
    }
    if (type === 'navigate') {
      return { action: 'navigate', navigation_path: navPath };
    }
    if (type === 'url') {
      return { action: 'url', url_path: urlPath };
    }
    if (type === 'perform-action') {
      const obj: Record<string, unknown> = {
        ...(prev?.action === 'perform-action' || prev?.action === 'call-service' ? prev : {}),
        action: 'perform-action',
        perform_action: service,
      };
      delete obj.service;
      if (serviceEntity) {
        obj.target = { ...(obj.target as Record<string, unknown> | undefined), entity_id: serviceEntity };
      } else {
        delete obj.target;
      }
      return obj;
    }
    if (type === 'm3e-history') {
      const obj: Record<string, unknown> = { action: 'm3e-history' };
      if (entity) obj.entity = entity;
      if (historyStyle && historyStyle !== 'auto') obj.history_style = historyStyle;
      return obj;
    }
    return entity ? { action: type, entity } : { action: type };
  }

  private _onActionFormChanged(idx: number, row: ActionFormRow): void {
    const prev = this._actions[idx];
    if (!prev) return;
    const holdObj =
      row.hold_action_type && row.hold_action_type !== 'none'
        ? this._buildActionObject(
            row.hold_action_type,
            row.hold_entity,
            row.hold_navigation_path,
            row.hold_url_path,
            row.hold_service,
            row.hold_service_entity,
            row.hold_card_action,
            prev.hold_action as Record<string, unknown> | undefined,
            row.hold_history_style,
          )
        : undefined;

    const updated: M3EHeaderActionConfig = {
      ...prev,
      shape: row.shape,
      icon: row.icon || undefined,
      label: row.label || undefined,
      aria_label: row.aria_label || undefined,
      state_entity: row.state_entity || undefined,
      history_style:
        row.tap_action_type === 'm3e-history' && row.tap_history_style && row.tap_history_style !== 'auto'
          ? row.tap_history_style
          : undefined,
      hold_history_style:
        row.hold_action_type === 'm3e-history' && row.hold_history_style && row.hold_history_style !== 'auto'
          ? row.hold_history_style
          : undefined,
      tap_action: this._buildActionObject(
        row.tap_action_type,
        row.tap_entity,
        row.tap_navigation_path,
        row.tap_url_path,
        row.tap_service,
        row.tap_service_entity,
        row.tap_card_action,
        prev.tap_action as Record<string, unknown> | undefined,
        row.tap_history_style,
      ),
      hold_action: holdObj,
    };

    const nextActions = this._actions.map((item, i) =>
      i === idx
        ? updated
        : {
            ...item,
            tap_action: item.tap_action ? { ...item.tap_action } : { action: 'none' },
            hold_action: item.hold_action ? { ...item.hold_action } : undefined,
          },
    );
    this._updateActions(nextActions);
  }

  private _buildActionSchema(row: ActionFormRow): unknown[] {
    const it = this._isIt;
    const isWide = row.shape === 'pill_text' || row.shape === 'extended_pill';
    const isStateful = STATEFUL_HEADER_ACTION_SHAPES.has(row.shape);

    const schema: unknown[] = [
      {
        name: 'shape',
        selector: {
          select: {
            mode: 'dropdown',
            options: SHAPE_OPTIONS.map((o) => ({
              value: o.value,
              label: it ? o.labelIt : o.labelEn,
            })),
          },
        },
      },
      {
        name: 'icon',
        selector: { icon: {} },
      },
    ];

    if (isWide) {
      schema.push({ name: 'label', selector: { text: {} } });
    }
    if (isStateful) {
      schema.push({ name: 'state_entity', selector: { entity: {} } });
    }

    const pushTargetFields = (prefix: 'tap' | 'hold', actionType: string) => {
      if (actionType === 'card-action') {
        if (this.cardActionOptions.length > 0) {
          schema.push({
            name: `${prefix}_card_action`,
            selector: {
              select: {
                mode: 'dropdown',
                options: this.cardActionOptions.map((o) => ({ value: o.value, label: o.label })),
              },
            },
          });
        } else {
          schema.push({ name: `${prefix}_card_action`, selector: { text: {} } });
        }
      } else if (actionType === 'navigate') {
        schema.push({ name: `${prefix}_navigation_path`, selector: { navigation: {} } });
      } else if (actionType === 'url') {
        schema.push({ name: `${prefix}_url_path`, selector: { text: { type: 'url' } } });
      } else if (actionType === 'perform-action') {
        schema.push(
          { name: `${prefix}_service`, selector: { text: {} } },
          { name: `${prefix}_service_entity`, selector: { entity: {} } },
        );
      } else if (actionType === 'm3e-history') {
        schema.push({ name: `${prefix}_entity`, selector: { entity: {} } });
        const targetEntity = (prefix === 'tap' ? row.tap_entity : row.hold_entity) || this.entityId;
        schema.push({
          name: `${prefix}_history_style`,
          selector: {
            select: {
              mode: 'dropdown',
              options: buildHistoryStyleOptions(this.hass, targetEntity, it),
            },
          },
        });
      } else if (
        actionType === 'toggle' ||
        actionType === 'more-info' ||
        actionType === 'm3e-device-selectors' ||
        actionType === 'm3e-entity-popup' ||
        actionType === 'm3e-remote' ||
        actionType === 'm3e-cast'
      ) {
        schema.push({ name: `${prefix}_entity`, selector: { entity: {} } });
      }
    };

    schema.push({
      name: 'tap_action_type',
      selector: {
        select: {
          mode: 'dropdown',
          options: ACTION_TYPES.map((o) => ({
            value: o.value,
            label: it ? o.labelIt : o.labelEn,
          })),
        },
      },
    });
    pushTargetFields('tap', row.tap_action_type);

    schema.push({
      name: 'hold_action_type',
      selector: {
        select: {
          mode: 'dropdown',
          options: ACTION_TYPES.map((o) => ({
            value: o.value,
            label: it ? o.labelIt : o.labelEn,
          })),
        },
      },
    });
    pushTargetFields('hold', row.hold_action_type);

    return schema;
  }

  private _buildHeaderSchema(cfg: M3EPopupHeaderConfig): {
    schema: unknown[];
    data: Record<string, unknown>;
  } {
    const it = this._isIt;
    const titleMode = this._effectiveTitleMode(cfg);
    const subtitleMode = this._effectiveSubtitleMode(cfg);
    const effectiveTitleEntity = cfg.title_entity || this.entityId || '';
    const effectiveSubtitleEntity = cfg.subtitle_entity || this.entityId || '';

    const schema: unknown[] = [
      {
        name: 'format',
        selector: {
          select: {
            mode: 'dropdown',
            options: [
              { value: 'small', label: it ? 'Small (64px — × a sinistra)' : 'Small (64px — × left)' },
              {
                value: 'large',
                label: it
                  ? 'Large (152px — richiede fullscreen)'
                  : 'Large (152px — requires fullscreen)',
              },
              {
                value: 'fullscreen_tonal',
                label: it
                  ? 'Fullscreen Tonale (152px — freccia ←)'
                  : 'Fullscreen Tonal (152px — arrow ←)',
              },
            ],
          },
        },
      },
      {
        name: 'title_mode',
        selector: {
          select: {
            mode: 'dropdown',
            options: [
              { value: 'auto', label: it ? 'Automatico (card)' : 'Automatic (card)' },
              { value: 'entity_name', label: it ? 'Nome entità / testo' : 'Entity name / text' },
              { value: 'attribute', label: it ? 'Attributo entità' : 'Entity attribute' },
              { value: 'template', label: it ? 'Template (Jinja2)' : 'Template (Jinja2)' },
            ],
          },
        },
      },
    ];

    if (titleMode === 'entity_name') {
      schema.push(
        { name: 'title_entity', selector: { entity: {} } },
        {
          name: 'title',
          selector: { entity_name: {} },
          context: { entity: 'title_entity' },
        },
      );
    } else if (titleMode === 'attribute') {
      schema.push(
        { name: 'title_entity', selector: { entity: {} } },
        {
          name: 'title_attribute',
          selector: { attribute: { entity_id: effectiveTitleEntity } },
        },
      );
    } else if (titleMode === 'template') {
      schema.push({ name: 'title_template', selector: { template: {} } });
    }

    schema.push({ name: 'hide_subtitle', selector: { boolean: {} } });

    if (!cfg.hide_subtitle) {
      schema.push({
        name: 'subtitle_mode',
        selector: {
          select: {
            mode: 'dropdown',
            options: [
              { value: 'auto', label: it ? 'Automatico (card)' : 'Automatic (card)' },
              {
                value: 'state_content',
                label: it ? 'Contenuto stato / attributi' : 'State / attribute content',
              },
              { value: 'attribute', label: it ? 'Attributo entità' : 'Entity attribute' },
              { value: 'text', label: it ? 'Testo libero' : 'Custom text' },
              { value: 'template', label: it ? 'Template (Jinja2)' : 'Template (Jinja2)' },
            ],
          },
        },
      });

      if (subtitleMode === 'state_content') {
        schema.push(
          { name: 'subtitle_entity', selector: { entity: {} } },
          {
            name: 'subtitle_state_content',
            selector: { ui_state_content: { allow_name: false } },
            context: { filter_entity: 'subtitle_entity' },
          },
        );
      } else if (subtitleMode === 'attribute') {
        schema.push(
          { name: 'subtitle_entity', selector: { entity: {} } },
          {
            name: 'subtitle_attribute',
            selector: { attribute: { entity_id: effectiveSubtitleEntity } },
          },
        );
      } else if (subtitleMode === 'text') {
        schema.push({ name: 'subtitle', selector: { text: {} } });
      } else if (subtitleMode === 'template') {
        schema.push({ name: 'subtitle_template', selector: { template: {} } });
      }
    }

    const data: Record<string, unknown> = {
      format: cfg.format ?? 'small',
      title_mode: titleMode,
      title_entity: effectiveTitleEntity,
      title: cfg.title,
      title_attribute: cfg.title_attribute ?? '',
      title_template: cfg.title_template ?? '',
      hide_subtitle: Boolean(cfg.hide_subtitle),
      subtitle_mode: subtitleMode,
      subtitle_entity: effectiveSubtitleEntity,
      subtitle_state_content: cfg.subtitle_state_content,
      subtitle_attribute: cfg.subtitle_attribute ?? '',
      subtitle: cfg.subtitle ?? '',
      subtitle_template: cfg.subtitle_template ?? '',
    };

    return { schema, data };
  }

  protected override render() {
    const it = this._isIt;
    const cfg = this.value ?? {};
    const fmt = cfg.format ?? 'small';
    const actions = this._actions;
    const wideCount = actions.filter((a) => WIDE_HEADER_ACTION_SHAPES.has(a.shape)).length;
    const showSpaceWarning =
      (!this.fullscreen || fmt === 'small') &&
      (actions.length > 3 || (wideCount > 0 && actions.length > 2));
    const { schema, data } = this._buildHeaderSchema(cfg);

    return html`
      <ha-expansion-panel
        outlined
        .header=${it ? 'Header Pop-up' : 'Popup Header'}
        @value-changed=${(e: Event) => e.stopPropagation()}
      >
        <ha-icon slot="leading-icon" icon="mdi:page-layout-header"></ha-icon>
        <div class="panel-body">
          <ha-form
            .hass=${this.hass}
            .data=${data}
            .schema=${schema}
            .computeLabel=${this._computeHeaderLabel}
            @value-changed=${this._onHeaderFormChanged}
          ></ha-form>

          ${!this.fullscreen && fmt !== 'small'
            ? html`<p class="hint">
                ${it
                  ? 'Attiva "Apri popup a schermo intero" per usare questo formato. In modale/sheet viene usato "small".'
                  : 'Enable "Open popup fullscreen" to use this format. Falls back to "small" otherwise.'}
              </p>`
            : nothing}

          <div class="actions-header">
            <span class="section-label">
              ${it ? `Pulsanti header (${actions.length})` : `Header buttons (${actions.length})`}
              ${this._isUsingDefaults && actions.length > 0
                ? html`<span class="default-badge">Default</span>`
                : nothing}
            </span>
            <div class="actions-toolbar">
              ${!this._isUsingDefaults && this._effectiveDefaultActions.length > 0
                ? html`
                    <ha-button class="reset-defaults-btn" @click=${() => this._resetDefaults()}>
                      ${it ? 'Ripristina predefiniti' : 'Reset defaults'}
                    </ha-button>
                  `
                : nothing}
              <ha-button @click=${() => this._addAction()}>
                <ha-icon slot="icon" icon="mdi:plus"></ha-icon>
                ${it ? 'Aggiungi' : 'Add'}
              </ha-button>
            </div>
          </div>

          ${showSpaceWarning
            ? html`<p class="hint">
                ${it
                  ? 'Su header "small" si consigliano max 3 pulsanti compatti o 2 larghi (switch/pillola).'
                  : 'On "small" header, use max 3 compact icons or 2 wide buttons (switch/pill).'}
              </p>`
            : nothing}

          ${actions.length === 0
            ? html`<p class="hint">
                ${it ? 'Nessun pulsante configurato.' : 'No buttons configured.'}
              </p>`
            : html`
                <div class="actions-list">
                  ${actions.map((action, idx) => {
                    const row = this._actionToFormRow(action);
                    const shapeLabel =
                      SHAPE_OPTIONS.find((s) => s.value === action.shape)?.[
                        it ? 'labelIt' : 'labelEn'
                      ] ?? action.shape;
                    const summary = action.label || shapeLabel;
                    return html`
                      <ha-expansion-panel
                        outlined
                        .expanded=${this._expandedIdx === idx}
                        .header=${summary}
                        @expanded-changed=${(e: CustomEvent<{ value: boolean }>) => {
                          e.stopPropagation();
                          this._expandedIdx = e.detail.value ? idx : this._expandedIdx === idx ? null : this._expandedIdx;
                        }}
                      >
                        <ha-icon
                          slot="leading-icon"
                          icon=${action.icon || 'mdi:gesture-tap-button'}
                        ></ha-icon>
                        <div slot="icons" class="row-controls" @click=${(e: Event) => e.stopPropagation()}>
                          <ha-icon-button
                            .disabled=${idx === 0}
                            .label=${it ? 'Sposta su' : 'Move up'}
                            @click=${() => this._moveAction(idx, -1)}
                          >
                            <ha-icon icon="mdi:chevron-up"></ha-icon>
                          </ha-icon-button>
                          <ha-icon-button
                            .disabled=${idx === actions.length - 1}
                            .label=${it ? 'Sposta giù' : 'Move down'}
                            @click=${() => this._moveAction(idx, 1)}
                          >
                            <ha-icon icon="mdi:chevron-down"></ha-icon>
                          </ha-icon-button>
                          <ha-icon-button
                            .label=${it ? 'Rimuovi' : 'Remove'}
                            @click=${() => this._removeAction(idx)}
                          >
                            <ha-icon icon="mdi:delete-outline"></ha-icon>
                          </ha-icon-button>
                        </div>
                        <div class="action-body">
                          <ha-form
                            .hass=${this.hass}
                            .data=${row}
                            .schema=${this._buildActionSchema(row)}
                            .computeLabel=${this._computeActionLabel}
                            @value-changed=${(e: CustomEvent<{ value: ActionFormRow }>) => {
                              e.stopPropagation();
                              this._onActionFormChanged(idx, e.detail.value);
                            }}
                          ></ha-form>
                        </div>
                      </ha-expansion-panel>
                    `;
                  })}
                </div>
              `}
        </div>
      </ha-expansion-panel>
    `;
  }

  static override styles = css`
    :host {
      display: block;
    }

    .panel-body {
      padding: 12px 16px 16px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .actions-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
      padding-top: 4px;
      border-top: 1px solid var(--divider-color, rgba(255, 255, 255, 0.12));
    }

    .section-label {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 13px;
      font-weight: 500;
      color: var(--secondary-text-color);
    }

    .default-badge {
      display: inline-flex;
      align-items: center;
      padding: 1px 7px;
      border-radius: 9999px;
      font-size: 11px;
      font-weight: 500;
      background: rgba(var(--rgb-primary-color, 138, 180, 248), 0.14);
      color: var(--primary-color, #8ab4f8);
    }

    .actions-toolbar {
      display: flex;
      align-items: center;
      gap: 4px;
    }

    .actions-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .action-body {
      padding: 8px 16px 16px;
    }

    .row-controls {
      display: flex;
      align-items: center;
    }

    .hint {
      margin: 0;
      font-size: 12px;
      line-height: 16px;
      color: var(--secondary-text-color);
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-popup-header-editor': M3EPopupHeaderEditor;
  }
}
