import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import type {
  HassEntity,
  HomeAssistant,
  M3ECustomPopupConfig,
  M3ECustomPopupSelectorItem,
} from '../types/home-assistant';
import type { RemoteSelectorRequest } from '../utils/remote-custom-controls';
import { m3ePress } from '../utils/m3e-press';

const RUNNING_STATES = new Set(['on', 'playing', 'cleaning', 'active', 'open', 'heating', 'cooling']);

@customElement('m3e-custom-popup')
export class M3ECustomPopup extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ type: String }) public entityId?: string;
  @property({ attribute: false }) public config?: M3ECustomPopupConfig;

  @state() private _draggingVolume = false;
  @state() private _dragVolumePct = 0;
  @state() private _pendingVolumePct: number | null = null;
  @state() private _optimisticRunning = false;
  @state() private _optimisticPowerOn = false;
  @state() private _optimisticMuteActive = false;
  @state() private _pendingRunning: boolean | null = null;
  @state() private _pendingPowerOn: boolean | null = null;
  @state() private _pendingMuteActive: boolean | null = null;
  @state() private _lastSingleLabel = '';

  private _pendingVolumeTimer: number | null = null;
  private _pendingVolumeBaseline = '';
  private _pendingRunningTimer: number | null = null;
  private _pendingRunningBaseline = '';
  private _pendingPowerTimer: number | null = null;
  private _pendingPowerBaseline = '';
  private _pendingMuteTimer: number | null = null;
  private _pendingMuteBaseline = '';

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    if (this._pendingVolumeTimer !== null) {
      window.clearTimeout(this._pendingVolumeTimer);
      this._pendingVolumeTimer = null;
    }
    if (this._pendingRunningTimer !== null) {
      window.clearTimeout(this._pendingRunningTimer);
      this._pendingRunningTimer = null;
    }
    if (this._pendingPowerTimer !== null) {
      window.clearTimeout(this._pendingPowerTimer);
      this._pendingPowerTimer = null;
    }
    if (this._pendingMuteTimer !== null) {
      window.clearTimeout(this._pendingMuteTimer);
      this._pendingMuteTimer = null;
    }
  }

  protected updated(): void {
    if (!this._draggingVolume && this._pendingVolumePct !== null) {
      const ent = this._getStateObj(this.config?.volume_entity);
      const sig = `${ent?.state ?? ''}|${String(ent?.attributes?.volume_level ?? '')}|${String(ent?.attributes?.brightness ?? '')}|${String(ent?.attributes?.percentage ?? '')}|${String(ent?.attributes?.current_position ?? '')}`;
      if (sig !== this._pendingVolumeBaseline) {
        if (this._pendingVolumeTimer !== null) {
          window.clearTimeout(this._pendingVolumeTimer);
          this._pendingVolumeTimer = null;
        }
        this._pendingVolumePct = null;
      }
    }
    if (this._pendingRunning !== null) {
      const ent = this._getStateObj(this.config?.start_stop_entity);
      const sig = `${ent?.state ?? ''}`;
      if (sig !== this._pendingRunningBaseline) {
        if (this._pendingRunningTimer !== null) {
          window.clearTimeout(this._pendingRunningTimer);
          this._pendingRunningTimer = null;
        }
        this._pendingRunning = null;
      }
    }
    if (this._pendingPowerOn !== null) {
      const ent = this._getStateObj(this.config?.power_entity);
      const sig = `${ent?.state ?? ''}`;
      if (sig !== this._pendingPowerBaseline) {
        if (this._pendingPowerTimer !== null) {
          window.clearTimeout(this._pendingPowerTimer);
          this._pendingPowerTimer = null;
        }
        this._pendingPowerOn = null;
      }
    }
    if (this._pendingMuteActive !== null) {
      const cfg = this.config;
      const ent = this._getStateObj(cfg?.mute_entity || cfg?.volume_entity || cfg?.media_player_entity);
      const sig = `${ent?.state ?? ''}|${String(ent?.attributes?.is_volume_muted ?? '')}`;
      if (sig !== this._pendingMuteBaseline) {
        if (this._pendingMuteTimer !== null) {
          window.clearTimeout(this._pendingMuteTimer);
          this._pendingMuteTimer = null;
        }
        this._pendingMuteActive = null;
      }
    }
  }

  private get _isIt(): boolean {
    return String(this.hass?.language ?? 'it').toLowerCase().startsWith('it');
  }

  private _getStateObj(id?: string): HassEntity | undefined {
    const resolved = id?.trim() || this.entityId?.trim();
    return resolved && this.hass ? this.hass.states[resolved] : undefined;
  }

  private _isEntityActive(ent?: HassEntity): boolean {
    if (!ent) return false;
    return RUNNING_STATES.has(String(ent.state ?? '').toLowerCase());
  }

  private async _runAction(opts: {
    ir?: string;
    service?: string;
    entity?: string;
    fallbackEntity?: string;
    mode?: 'on' | 'off' | 'toggle' | 'press';
  }): Promise<void> {
    if (!this.hass) return;
    const cfg = this.config;

    const ir = opts.ir?.trim();
    if (ir && cfg?.remote_entity?.trim()) {
      await this.hass.callService('remote', 'send_command', {
        entity_id: cfg.remote_entity.trim(),
        command: ir,
        ...(cfg.remote_device?.trim() ? { device: cfg.remote_device.trim() } : {}),
      });
      return;
    }

    const svc = opts.service?.trim();
    const targetEnt = opts.entity?.trim() || opts.fallbackEntity?.trim();
    if (svc && svc.includes('.')) {
      const [domain, service] = svc.split('.', 2);
      await this.hass.callService(domain, service, targetEnt ? { entity_id: targetEnt } : {});
      return;
    }

    if (!targetEnt) return;
    const domain = targetEnt.split('.')[0];
    if (domain === 'scene') {
      await this.hass.callService('scene', 'turn_on', { entity_id: targetEnt });
    } else if (domain === 'script') {
      await this.hass.callService('script', 'turn_on', { entity_id: targetEnt });
    } else if (domain === 'button') {
      await this.hass.callService('button', 'press', { entity_id: targetEnt });
    } else if (domain === 'input_button') {
      await this.hass.callService('input_button', 'press', { entity_id: targetEnt });
    } else {
      const action =
        opts.mode === 'on'
          ? 'turn_on'
          : opts.mode === 'off'
            ? 'turn_off'
            : 'toggle';
      await this.hass.callService('homeassistant', action, { entity_id: targetEnt });
    }
  }

  /* =========================================================================
     1. START / STOP
     ========================================================================= */
  private _isStartStopRunning(): boolean {
    if (this._pendingRunning !== null) return this._pendingRunning;
    const cfg = this.config;
    const ent = this._getStateObj(cfg?.start_stop_entity);
    if (ent) return this._isEntityActive(ent);
    return this._optimisticRunning;
  }

  private async _toggleStartStop(): Promise<void> {
    if (!this.hass) return;
    const cfg = this.config;
    const running = this._isStartStopRunning();
    const nextRunning = !running;
    const ent = this._getStateObj(cfg?.start_stop_entity);
    this._optimisticRunning = nextRunning;
    if (ent) {
      this._pendingRunningBaseline = `${ent.state ?? ''}`;
      this._pendingRunning = nextRunning;
      if (this._pendingRunningTimer !== null) {
        window.clearTimeout(this._pendingRunningTimer);
      }
      this._pendingRunningTimer = window.setTimeout(() => {
        this._pendingRunning = null;
        this._pendingRunningTimer = null;
      }, 10000);
    }

    if (running) {
      if (cfg?.start_stop_off_ir || cfg?.start_stop_off_service || cfg?.start_stop_off_entity) {
        await this._runAction({
          ir: cfg.start_stop_off_ir,
          service: cfg.start_stop_off_service,
          entity: cfg.start_stop_off_entity,
          mode: 'off',
        });
        return;
      }
    } else if (cfg?.start_stop_on_ir || cfg?.start_stop_on_service || cfg?.start_stop_on_entity) {
      await this._runAction({
        ir: cfg.start_stop_on_ir,
        service: cfg.start_stop_on_service,
        entity: cfg.start_stop_on_entity,
        mode: 'on',
      });
      return;
    }

    const eid = cfg?.start_stop_entity?.trim() || this.entityId?.trim();
    if (!eid) return;
    const domain = eid.split('.')[0];
    if (domain === 'media_player') {
      await this.hass.callService('media_player', running ? 'media_stop' : 'media_play', {
        entity_id: eid,
      });
    } else if (domain === 'vacuum') {
      await this.hass.callService('vacuum', running ? 'stop' : 'start', { entity_id: eid });
    } else {
      await this._runAction({ entity: eid, mode: running ? 'off' : 'on' });
    }
  }

  /* =========================================================================
     2. VOLUME (SLIDER OR UP/DOWN BUTTONS)
     ========================================================================= */
  private _readSliderPct(ent?: HassEntity): number {
    if (!ent) return 38;
    const domain = ent.entity_id.split('.')[0];
    const attrs = ent.attributes as Record<string, unknown>;
    if (domain === 'media_player') {
      return Math.round(Number(attrs.volume_level ?? 0.38) * 100);
    }
    if (domain === 'light') {
      const b = Number(attrs.brightness ?? 0);
      return ent.state === 'on' ? Math.round((b / 255) * 100) : 0;
    }
    if (domain === 'fan') {
      return ent.state === 'on' ? Math.round(Number(attrs.percentage ?? 0)) : 0;
    }
    if (domain === 'cover') {
      return Math.round(Number(attrs.current_position ?? (ent.state === 'open' ? 100 : 0)));
    }
    if (domain === 'number' || domain === 'input_number') {
      const min = Number(attrs.min ?? 0);
      const max = Number(attrs.max ?? 100);
      const val = Number(ent.state ?? min);
      if (max <= min) return 0;
      return Math.max(0, Math.min(100, Math.round(((val - min) / (max - min)) * 100)));
    }
    return Math.max(0, Math.min(100, Math.round(Number(ent.state ?? 0) || 0)));
  }

  private async _commitSliderPct(pct: number): Promise<void> {
    const ent = this._getStateObj(this.config?.volume_entity);
    if (!ent || !this.hass) return;
    const domain = ent.entity_id.split('.')[0];
    const attrs = ent.attributes as Record<string, unknown>;
    const clamped = Math.max(0, Math.min(100, pct));

    if (domain === 'media_player') {
      await this.hass.callService('media_player', 'volume_set', {
        entity_id: ent.entity_id,
        volume_level: clamped / 100,
      });
    } else if (domain === 'light') {
      await this.hass.callService('light', clamped > 0 ? 'turn_on' : 'turn_off', {
        entity_id: ent.entity_id,
        ...(clamped > 0 ? { brightness_pct: clamped } : {}),
      });
    } else if (domain === 'fan') {
      await this.hass.callService('fan', clamped > 0 ? 'set_percentage' : 'turn_off', {
        entity_id: ent.entity_id,
        ...(clamped > 0 ? { percentage: clamped } : {}),
      });
    } else if (domain === 'cover') {
      await this.hass.callService('cover', 'set_cover_position', {
        entity_id: ent.entity_id,
        position: clamped,
      });
    } else if (domain === 'number' || domain === 'input_number') {
      const min = Number(attrs.min ?? 0);
      const max = Number(attrs.max ?? 100);
      const step = Number(attrs.step ?? 1);
      const raw = min + (clamped / 100) * (max - min);
      const val = Math.round(raw / step) * step;
      await this.hass.callService(domain, 'set_value', {
        entity_id: ent.entity_id,
        value: Number(val.toFixed(4)),
      });
    }
  }

  private _onVolumePointerDown(e: PointerEvent): void {
    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture(e.pointerId);
    if (this._pendingVolumeTimer !== null) {
      window.clearTimeout(this._pendingVolumeTimer);
      this._pendingVolumeTimer = null;
    }
    this._pendingVolumePct = null;
    this._draggingVolume = true;
    this._updateDragVolume(e.clientY, target);
  }

  private _onVolumePointerMove(e: PointerEvent): void {
    if (!this._draggingVolume) return;
    this._updateDragVolume(e.clientY, e.currentTarget as HTMLElement);
  }

  private _onVolumePointerUp(): void {
    if (!this._draggingVolume) return;
    this._draggingVolume = false;
    const pct = this._dragVolumePct;
    const ent = this._getStateObj(this.config?.volume_entity);
    this._pendingVolumeBaseline = `${ent?.state ?? ''}|${String(ent?.attributes?.volume_level ?? '')}|${String(ent?.attributes?.brightness ?? '')}|${String(ent?.attributes?.percentage ?? '')}|${String(ent?.attributes?.current_position ?? '')}`;
    this._pendingVolumePct = pct;
    if (this._pendingVolumeTimer !== null) {
      window.clearTimeout(this._pendingVolumeTimer);
    }
    this._pendingVolumeTimer = window.setTimeout(() => {
      this._pendingVolumePct = null;
      this._pendingVolumeTimer = null;
    }, 10000);
    void this._commitSliderPct(pct);
  }

  private _updateDragVolume(clientY: number, el: HTMLElement): void {
    const rect = el.getBoundingClientRect();
    if (rect.height <= 0) return;
    const ratio = Math.max(0, Math.min(1, (rect.bottom - clientY) / rect.height));
    this._dragVolumePct = Math.round(ratio * 100);
  }

  private async _stepVolume(dir: 'up' | 'down'): Promise<void> {
    if (!this.hass) return;
    const cfg = this.config;
    const ir = dir === 'up' ? cfg?.volume_up_ir : cfg?.volume_down_ir;
    const service = dir === 'up' ? cfg?.volume_up_service : cfg?.volume_down_service;
    const entity = dir === 'up' ? cfg?.volume_up_entity : cfg?.volume_down_entity;

    if (ir || service || entity) {
      await this._runAction({ ir, service, entity, mode: 'press' });
      return;
    }

    const ent = this._getStateObj(cfg?.volume_entity);
    if (!ent) return;
    const domain = ent.entity_id.split('.')[0];
    if (domain === 'media_player') {
      await this.hass.callService('media_player', dir === 'up' ? 'volume_up' : 'volume_down', {
        entity_id: ent.entity_id,
      });
    } else if (domain === 'number' || domain === 'input_number') {
      const attrs = ent.attributes as Record<string, unknown>;
      const min = Number(attrs.min ?? 0);
      const max = Number(attrs.max ?? 100);
      const step = Number(attrs.step ?? 1);
      const cur = Number(ent.state ?? min);
      const next = Math.max(min, Math.min(max, cur + (dir === 'up' ? step : -step)));
      await this.hass.callService(domain, 'set_value', {
        entity_id: ent.entity_id,
        value: next,
      });
    }
  }

  /* =========================================================================
     3. MUTE / CUSTOM ACTION PILL
     ========================================================================= */
  private _isMutePressed(): boolean {
    if (this._pendingMuteActive !== null) return this._pendingMuteActive;
    const cfg = this.config;
    const ent = this._getStateObj(cfg?.mute_entity || cfg?.volume_entity);
    if (cfg?.mute_mode === 'action') return this._optimisticMuteActive;
    if (ent) {
      if (ent.entity_id.startsWith('media_player.') && !cfg?.mute_entity) {
        return Boolean(ent.attributes.is_volume_muted);
      }
      if (cfg?.mute_mode === 'on') return ent.state === 'on';
      if (cfg?.mute_mode === 'off') return ent.state === 'off';
      return this._isEntityActive(ent);
    }
    return this._optimisticMuteActive;
  }

  private async _onMuteClick(): Promise<void> {
    if (!this.hass) return;
    const cfg = this.config;
    const mode = cfg?.mute_mode ?? 'toggle';
    const nextMute =
      mode === 'on' ? true : mode === 'off' ? false : !this._isMutePressed();
    const targetEnt = this._getStateObj(cfg?.mute_entity || cfg?.volume_entity || cfg?.media_player_entity);
    this._optimisticMuteActive = nextMute;
    if (targetEnt && mode !== 'action') {
      this._pendingMuteBaseline = `${targetEnt.state ?? ''}|${String(targetEnt.attributes?.is_volume_muted ?? '')}`;
      this._pendingMuteActive = nextMute;
      if (this._pendingMuteTimer !== null) {
        window.clearTimeout(this._pendingMuteTimer);
      }
      this._pendingMuteTimer = window.setTimeout(() => {
        this._pendingMuteActive = null;
        this._pendingMuteTimer = null;
      }, 10000);
    }

    if (cfg?.mute_ir || cfg?.mute_service) {
      await this._runAction({
        ir: cfg.mute_ir,
        service: cfg.mute_service,
        entity: cfg.mute_entity,
        mode: mode === 'action' ? 'press' : mode,
      });
      return;
    }

    const customEid = cfg?.mute_entity?.trim();
    if (customEid) {
      await this._runAction({
        entity: customEid,
        mode: mode === 'action' ? 'toggle' : mode,
      });
      return;
    }

    const mediaEnt = this._getStateObj(cfg?.volume_entity || cfg?.media_player_entity);
    if (mediaEnt && mediaEnt.entity_id.startsWith('media_player.')) {
      const muted = Boolean(mediaEnt.attributes.is_volume_muted);
      await this.hass.callService('media_player', 'volume_mute', {
        entity_id: mediaEnt.entity_id,
        is_volume_muted: !muted,
      });
    }
  }

  /* =========================================================================
     5. ON / OFF SEGMENTED CONTROL
     ========================================================================= */
  private _isPowerOn(): boolean {
    if (this._pendingPowerOn !== null) return this._pendingPowerOn;
    const ent = this._getStateObj(this.config?.power_entity);
    if (ent) return this._isEntityActive(ent);
    return this._optimisticPowerOn;
  }

  private async _setPower(on: boolean): Promise<void> {
    if (!this.hass) return;
    const cfg = this.config;
    const ent = this._getStateObj(cfg?.power_entity);
    this._optimisticPowerOn = on;
    if (ent) {
      this._pendingPowerBaseline = `${ent.state ?? ''}`;
      this._pendingPowerOn = on;
      if (this._pendingPowerTimer !== null) {
        window.clearTimeout(this._pendingPowerTimer);
      }
      this._pendingPowerTimer = window.setTimeout(() => {
        this._pendingPowerOn = null;
        this._pendingPowerTimer = null;
      }, 10000);
    }

    if (on && (cfg?.on_ir || cfg?.on_service || cfg?.on_entity)) {
      await this._runAction({
        ir: cfg.on_ir,
        service: cfg.on_service,
        entity: cfg.on_entity,
        mode: 'on',
      });
      return;
    }
    if (!on && (cfg?.off_ir || cfg?.off_service || cfg?.off_entity)) {
      await this._runAction({
        ir: cfg.off_ir,
        service: cfg.off_service,
        entity: cfg.off_entity,
        mode: 'off',
      });
      return;
    }

    const eid = cfg?.power_entity?.trim() || this.entityId?.trim();
    if (eid) {
      await this._runAction({ entity: eid, mode: on ? 'on' : 'off' });
    }
  }

  /* =========================================================================
     6. MEDIA PLAYER TRANSPORT
     ========================================================================= */
  private async _triggerMediaButton(kind: 'prev' | 'play' | 'pause' | 'next'): Promise<void> {
    if (!this.hass) return;
    const cfg = this.config;
    const map = {
      prev: { ir: cfg?.prev_ir, svc: cfg?.prev_service, ent: cfg?.prev_entity, native: 'media_previous_track' },
      play: { ir: cfg?.play_ir, svc: cfg?.play_service, ent: cfg?.play_entity, native: 'media_play' },
      pause: { ir: cfg?.pause_ir, svc: cfg?.pause_service, ent: cfg?.pause_entity, native: 'media_pause' },
      next: { ir: cfg?.next_ir, svc: cfg?.next_service, ent: cfg?.next_entity, native: 'media_next_track' },
    }[kind];

    if (map.ir || map.svc || map.ent) {
      await this._runAction({ ir: map.ir, service: map.svc, entity: map.ent, mode: 'press' });
      return;
    }

    const mediaEid = cfg?.media_player_entity?.trim() || this.entityId?.trim();
    if (!mediaEid) return;
    await this.hass.callService('media_player', map.native, { entity_id: mediaEid });
  }

  /* =========================================================================
     7 & 8. SELECTORS (APP / SCENES / IR / MULTI-SELECTOR)
     ========================================================================= */
  private _emitSelectorRequest(req: RemoteSelectorRequest): void {
    this.dispatchEvent(
      new CustomEvent<RemoteSelectorRequest>('m3e-open-selector', {
        detail: req,
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _getEntitySelectorInfo(eid?: string): {
    options: string[];
    current: string;
    domain: string;
    label: string;
  } {
    const ent = eid ? this.hass?.states[eid] : undefined;
    if (!ent) return { options: [], current: '—', domain: '', label: eid ?? '' };
    const domain = ent.entity_id.split('.')[0];
    const attrs = ent.attributes as Record<string, unknown>;
    const label = String(attrs.friendly_name || ent.entity_id);
    if (domain === 'select' || domain === 'input_select') {
      const opts = Array.isArray(attrs.options) ? attrs.options.map(String) : [];
      return { options: opts, current: String(ent.state ?? '—'), domain, label };
    }
    if (domain === 'media_player') {
      const opts = Array.isArray(attrs.source_list) ? attrs.source_list.map(String) : [];
      return { options: opts, current: String(attrs.source ?? ent.state ?? '—'), domain, label };
    }
    if (domain === 'light') {
      const opts = Array.isArray(attrs.effect_list) ? attrs.effect_list.map(String) : [];
      return { options: opts, current: String(attrs.effect ?? ent.state ?? '—'), domain, label };
    }
    return { options: [], current: String(ent.state ?? '—'), domain, label };
  }

  private _selectEntityOption(eid: string, domain: string, value: string): void {
    if (!this.hass) return;
    if (domain === 'select' || domain === 'input_select') {
      void this.hass.callService(domain, 'select_option', { entity_id: eid, option: value });
    } else if (domain === 'media_player') {
      void this.hass.callService('media_player', 'select_source', { entity_id: eid, source: value });
    } else if (domain === 'light') {
      void this.hass.callService('light', 'turn_on', { entity_id: eid, effect: value });
    }
  }

  private _getSingleSelectorScenes(): HassEntity[] {
    if (!this.hass) return [];
    const ids = this.config?.single_selector_scenes ?? [];
    if (ids.length > 0) {
      return ids
        .map((id) => this.hass!.states[id])
        .filter((e): e is HassEntity => Boolean(e));
    }
    return Object.values(this.hass.states)
      .filter((e) => e.entity_id.startsWith('scene.'))
      .slice(0, 20);
  }

  private _openSingleSelector(): void {
    const cfg = this.config;
    if (!cfg || !this.hass) return;
    const mode = cfg.single_selector_mode ?? 'entity';
    const fallbackTitle = cfg.single_selector_name?.trim() || (this._isIt ? 'Selettore' : 'Selector');

    if (mode === 'ir_commands') {
      const items = cfg.single_selector_ir_items ?? [];
      if (items.length === 0) return;
      this._emitSelectorRequest({
        title: fallbackTitle,
        options: items.map((i) => i.label),
        current: this._lastSingleLabel,
        onSelect: (chosenLabel: string) => {
          const hit = items.find((i) => i.label === chosenLabel);
          if (!hit) return;
          this._lastSingleLabel = hit.label;
          void this._runAction({ ir: hit.command });
        },
      });
      return;
    }

    if (mode === 'scenes') {
      const scenes = this._getSingleSelectorScenes();
      if (scenes.length === 0) return;
      const labels = scenes.map((s) => String(s.attributes.friendly_name || s.entity_id));
      this._emitSelectorRequest({
        title: fallbackTitle,
        options: labels,
        current: this._lastSingleLabel,
        onSelect: (chosenLabel: string) => {
          const hit = scenes.find(
            (s) => String(s.attributes.friendly_name || s.entity_id) === chosenLabel,
          );
          if (!hit) return;
          this._lastSingleLabel = chosenLabel;
          void this._runAction({ entity: hit.entity_id });
        },
      });
      return;
    }

    // Default: 'entity'
    const eid = cfg.single_selector_entity?.trim() || cfg.media_player_entity?.trim() || this.entityId?.trim();
    if (!eid) return;
    const info = this._getEntitySelectorInfo(eid);
    if (info.options.length === 0) {
      this.dispatchEvent(
        new CustomEvent('hass-more-info', {
          bubbles: true,
          composed: true,
          detail: { entityId: eid },
        }),
      );
      return;
    }
    this._emitSelectorRequest({
      title: cfg.single_selector_name?.trim() || info.label,
      options: info.options,
      current: info.current,
      onSelect: (val: string) => {
        this._lastSingleLabel = val;
        this._selectEntityOption(eid, info.domain, val);
      },
    });
  }

  private _openMultiSelector(item: M3ECustomPopupSelectorItem): void {
    if (!item.entity || !this.hass) return;
    const info = this._getEntitySelectorInfo(item.entity);
    if (info.options.length === 0) {
      this.dispatchEvent(
        new CustomEvent('hass-more-info', {
          bubbles: true,
          composed: true,
          detail: { entityId: item.entity },
        }),
      );
      return;
    }
    this._emitSelectorRequest({
      title: item.name?.trim() || info.label,
      options: info.options,
      current: info.current,
      onSelect: (val: string) => {
        this._selectEntityOption(item.entity, info.domain, val);
      },
    });
  }

  private _formatStatusText(): string {
    const cfg = this.config;
    const ent = this._getStateObj(cfg?.state_entity);
    if (!ent || !this.hass) return '';
    const prefix = cfg?.state_prefix?.trim() ? `${cfg.state_prefix.trim()} ` : '';
    const attr = cfg?.state_attribute?.trim();
    if (attr) {
      const val = ent.attributes[attr];
      if (val === undefined || val === null || val === '') return '';
      return `${prefix}${String(val)}`;
    }
    const formatted = this.hass.formatEntityState
      ? this.hass.formatEntityState(ent)
      : String(ent.state ?? '');
    return `${prefix}${formatted}`;
  }

  protected render() {
    if (!this.config || !this.hass) return nothing;
    const cfg = this.config;
    const it = this._isIt;

    const isRunning = this._isStartStopRunning();
    const startLabel = cfg.start_label?.trim() || 'Start';
    const stopLabel = cfg.stop_label?.trim() || 'Stop';

    const volEnt = this._getStateObj(cfg.volume_entity);
    const isMediaMuted =
      volEnt?.entity_id.startsWith('media_player.') && Boolean(volEnt.attributes.is_volume_muted);
    const liveVol = this._readSliderPct(volEnt);
    const volumePct = this._draggingVolume
      ? this._dragVolumePct
      : this._pendingVolumePct !== null
        ? this._pendingVolumePct
        : isMediaMuted
          ? 0
          : liveVol;
    const volumeMode = cfg.volume_mode ?? 'slider';

    const mutePressed = this._isMutePressed();
    const muteLabel = mutePressed
      ? cfg.mute_active_label?.trim() || cfg.mute_label?.trim() || (it ? 'Riattiva audio' : 'Unmute')
      : cfg.mute_label?.trim() || 'Mute';
    const muteIcon = cfg.mute_icon?.trim();

    const statusText = cfg.show_state ? this._formatStatusText() : '';

    const powerOn = this._isPowerOn();
    const onLabel = cfg.on_label?.trim() || 'On';
    const offLabel = cfg.off_label?.trim() || 'Off';

    const mediaObj = this._getStateObj(cfg.media_player_entity);
    const isPlaying = mediaObj?.state === 'playing';

    const singleMode = cfg.single_selector_mode ?? 'entity';
    const singleTitle = cfg.single_selector_name?.trim() || (singleMode === 'scenes' ? 'Scene' : 'App');
    let singleVal = this._lastSingleLabel || '—';
    if (singleMode === 'entity') {
      const eid = cfg.single_selector_entity?.trim() || cfg.media_player_entity?.trim() || this.entityId?.trim();
      singleVal = this._getEntitySelectorInfo(eid).current;
    }

    const multiSelectors = (cfg.selectors ?? []).filter((s) => Boolean(s?.entity));

    return html`
      <div class="custom-root">
        ${cfg.show_start_stop
          ? html`
              <div class="start-stop-wrap">
                <button
                  type="button"
                  class="start-stop-btn"
                  data-running=${String(isRunning)}
                  aria-pressed=${String(isRunning)}
                  @click=${() => void this._toggleStartStop()}
                >
                  <ha-icon icon=${isRunning ? 'mdi:stop' : 'mdi:play'}></ha-icon>
                  <span class="start-stop-label">${isRunning ? stopLabel : startLabel}</span>
                </button>
              </div>
            `
          : nothing}

        ${cfg.show_volume || cfg.show_mute
          ? html`
              <div class="volume-wrap">
                ${cfg.show_volume
                  ? volumeMode === 'buttons'
                    ? html`
                        <div class="volume-rocker m3e-connected-group is-vertical" role="group" aria-label=${cfg.volume_name || 'Volume'}>
                          <button
                            type="button"
                            class="rocker-btn m3e-connected-btn"
                            aria-label=${it ? 'Alza volume' : 'Volume up'}
                            @pointerdown=${m3ePress}
                            @click=${() => void this._stepVolume('up')}
                          >
                            <ha-icon icon=${cfg.volume_icon?.trim() || 'mdi:volume-high'}></ha-icon>
                          </button>
                          <button
                            type="button"
                            class="rocker-btn m3e-connected-btn"
                            aria-label=${it ? 'Abbassa volume' : 'Volume down'}
                            @pointerdown=${m3ePress}
                            @click=${() => void this._stepVolume('down')}
                          >
                            <ha-icon icon="mdi:volume-medium"></ha-icon>
                          </button>
                        </div>
                      `
                    : html`
                        <div
                          class="volume-track"
                          role="slider"
                          tabindex="0"
                          aria-label=${cfg.volume_name || 'Volume'}
                          aria-valuemin="0"
                          aria-valuemax="100"
                          aria-valuenow=${String(volumePct)}
                          @pointerdown=${this._onVolumePointerDown}
                          @pointermove=${this._onVolumePointerMove}
                          @pointerup=${this._onVolumePointerUp}
                          @pointercancel=${this._onVolumePointerUp}
                        >
                          <div
                            class="volume-fill"
                            data-dragging=${String(this._draggingVolume)}
                            style="transform: scaleY(${(volumePct / 100).toFixed(4)})"
                          ></div>
                          <div class="volume-overlay">
                            <ha-icon
                              icon=${cfg.volume_icon?.trim() ||
                              (isMediaMuted || volumePct === 0 ? 'mdi:volume-off' : 'mdi:volume-high')}
                            ></ha-icon>
                            ${cfg.volume_name?.trim()
                              ? html`<span class="volume-name">${cfg.volume_name.trim()}</span>`
                              : nothing}
                            <span class="volume-pct">
                              ${isMediaMuted ? (it ? 'Muto' : 'Muted') : `${volumePct}%`}
                            </span>
                          </div>
                        </div>
                      `
                  : nothing}

                ${cfg.show_mute
                  ? html`
                      <button
                        type="button"
                        class="mute-btn"
                        aria-pressed=${String(mutePressed)}
                        @click=${() => void this._onMuteClick()}
                      >
                        ${muteIcon ? html`<ha-icon icon=${muteIcon}></ha-icon>` : nothing}
                        <span>${muteLabel}</span>
                      </button>
                    `
                  : nothing}
              </div>
            `
          : nothing}

        ${statusText ? html`<p class="state-text">${statusText}</p>` : nothing}

        ${cfg.show_on_off
          ? html`
              <div class="segmented-power m3e-connected-group" role="group" aria-label="On Off">
                <button
                  type="button"
                  class="seg-btn m3e-connected-btn ${powerOn ? 'is-selected' : ''}"
                  aria-pressed=${String(powerOn)}
                  @pointerdown=${m3ePress}
                  @click=${() => void this._setPower(true)}
                >
                  <span>${onLabel}</span>
                </button>
                <button
                  type="button"
                  class="seg-btn m3e-connected-btn ${!powerOn ? 'is-selected' : ''}"
                  aria-pressed=${String(!powerOn)}
                  @pointerdown=${m3ePress}
                  @click=${() => void this._setPower(false)}
                >
                  <span>${offLabel}</span>
                </button>
              </div>
            `
          : nothing}

        ${cfg.show_player || cfg.show_single_selector
          ? html`
              <div class="media-stack">
                ${cfg.show_player
                  ? html`
                      <div class="player-row">
                        <button
                          type="button"
                          class="player-icon-btn m3e-icon-btn"
                          aria-label=${it ? 'Precedente' : 'Previous'}
                          @pointerdown=${m3ePress}
                          @click=${() => void this._triggerMediaButton('prev')}
                        >
                          <ha-icon icon="mdi:skip-previous"></ha-icon>
                        </button>
                        <button
                          type="button"
                          class="player-circle-btn m3e-icon-btn"
                          aria-label=${it ? 'Riproduci' : 'Play'}
                          aria-pressed=${String(isPlaying)}
                          @pointerdown=${m3ePress}
                          @click=${() => void this._triggerMediaButton('play')}
                        >
                          <ha-icon icon="mdi:play"></ha-icon>
                        </button>
                        <button
                          type="button"
                          class="player-circle-btn m3e-icon-btn"
                          aria-label=${it ? 'Pausa' : 'Pause'}
                          aria-pressed=${String(!isPlaying && Boolean(mediaObj))}
                          @pointerdown=${m3ePress}
                          @click=${() => void this._triggerMediaButton('pause')}
                        >
                          <ha-icon icon="mdi:pause"></ha-icon>
                        </button>
                        <button
                          type="button"
                          class="player-icon-btn m3e-icon-btn"
                          aria-label=${it ? 'Successivo' : 'Next'}
                          @pointerdown=${m3ePress}
                          @click=${() => void this._triggerMediaButton('next')}
                        >
                          <ha-icon icon="mdi:skip-next"></ha-icon>
                        </button>
                      </div>
                    `
                  : nothing}

                ${cfg.show_single_selector
                  ? html`
                      <button
                        type="button"
                        class="selector-pill"
                        @click=${() => this._openSingleSelector()}
                      >
                        <span class="selector-text">
                          <span class="selector-title">${singleTitle}</span>
                          <span class="selector-value">${singleVal}</span>
                        </span>
                        <ha-icon icon="mdi:chevron-down"></ha-icon>
                      </button>
                    `
                  : nothing}
              </div>
            `
          : nothing}

        ${cfg.show_selectors && multiSelectors.length > 0
          ? html`
              <div class="selectors-grid">
                ${multiSelectors.map((sel) => {
                  const info = this._getEntitySelectorInfo(sel.entity);
                  return html`
                    <button
                      type="button"
                      class="selector-pill"
                      @click=${() => this._openMultiSelector(sel)}
                    >
                      <span class="selector-text">
                        <span class="selector-title">${sel.name?.trim() || info.label}</span>
                        <span class="selector-value">${info.current}</span>
                      </span>
                      <ha-icon icon="mdi:chevron-down"></ha-icon>
                    </button>
                  `;
                })}
              </div>
            `
          : nothing}
      </div>
    `;
  }

  static styles = [
    m3eBaseStyles,
    css`
      :host {
        display: block;
        --m3e-spring-bouncy: 480ms linear(
          0, 0.24 7%, 0.78 17%, 1.12 28%, 1.16 34%,
          1.07 46%, 0.98 59%, 0.99 72%, 1.01 84%, 1
        );
      }

      .custom-root {
        display: flex;
        flex-direction: column;
        gap: 16px;
        width: 100%;
      }

      /* 1. Start / Stop */
      .start-stop-wrap {
        display: flex;
        justify-content: center;
        padding-top: 4px;
      }

      .start-stop-btn {
        width: 224px;
        height: 224px;
        border: none;
        cursor: pointer;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 8px;
        user-select: none;
        -webkit-tap-highlight-color: transparent;
        border-radius: 112px;
        background: var(--md-sys-color-secondary-container, #40465c);
        color: var(--md-sys-color-on-secondary-container, #dbe1ff);
        transition:
          border-radius var(--m3e-spring-bouncy),
          transform var(--m3e-spring-spatial-fast),
          background-color var(--m3e-spring-effects-default),
          color var(--m3e-spring-effects-default);
      }

      .start-stop-btn[data-running='false'] {
        border-radius: 28px;
        background: var(--md-sys-color-primary-container, #4c5c92);
        color: var(--md-sys-color-on-primary-container, #ced7ff);
      }

      .start-stop-btn:active {
        transform: scale(0.95);
      }

      .start-stop-btn ha-icon {
        --mdc-icon-size: 28px;
      }

      .start-stop-label {
        font-size: 16px;
        font-weight: 600;
        line-height: 24px;
        letter-spacing: 0.15px;
      }

      /* 2. Volume Slider / Rocker + Mute */
      .volume-wrap {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 12px;
      }

      .volume-track {
        position: relative;
        width: 112px;
        height: 224px;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-low, #1b1b1f);
        overflow: hidden;
        touch-action: none;
        user-select: none;
        cursor: ns-resize;
      }

      .volume-fill {
        position: absolute;
        inset: 0;
        transform-origin: bottom center;
        will-change: transform;
        background: var(--md-sys-color-surface-container-highest, #343438);
        transition: transform 150ms cubic-bezier(0.2, 0, 0, 1);
      }

      .volume-fill[data-dragging='true'] {
        transition: none;
      }

      .volume-overlay {
        position: relative;
        z-index: 1;
        height: 100%;
        padding: 0 8px;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 4px;
        pointer-events: none;
        text-align: center;
      }

      .volume-overlay ha-icon {
        --mdc-icon-size: 22px;
      }

      .volume-name {
        font-size: 12px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
        max-width: 96px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .volume-pct {
        font-size: 16px;
        font-weight: 600;
        line-height: 24px;
        font-variant-numeric: tabular-nums;
      }

      .volume-rocker {
        width: 112px;
        height: 224px;
      }

      .rocker-btn {
        flex: 1 1 0;
        border: 0;
        --m3e-connected-outer-radius: 56px;
        background: var(--md-sys-color-surface-container-high, #282930);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        display: grid;
        place-items: center;
        cursor: pointer;
      }

      .rocker-btn ha-icon {
        --mdc-icon-size: 24px;
      }

      .mute-btn {
        min-height: 48px;
        padding: 0 20px;
        border: none;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-high, #292a2e);
        color: var(--md-sys-color-on-surface, #e4e2e7);
        font-family: inherit;
        font-size: 14px;
        font-weight: 500;
        display: inline-flex;
        align-items: center;
        gap: 8px;
        cursor: pointer;
        transition:
          transform var(--m3e-spring-spatial-fast),
          background-color var(--m3e-spring-effects-fast),
          color var(--m3e-spring-effects-fast);
      }

      .mute-btn ha-icon {
        --mdc-icon-size: 18px;
      }

      .mute-btn[aria-pressed='true'] {
        background: var(--md-sys-color-primary-container, #4c5c92);
        color: var(--md-sys-color-on-primary-container, #ced7ff);
      }

      .mute-btn:active {
        transform: scale(0.95);
      }

      /* 4. Status Text */
      .state-text {
        margin: 0;
        padding: 4px 0;
        text-align: center;
        font-size: 20px;
        font-weight: 500;
        line-height: 24px;
        color: var(--md-sys-color-on-surface, #e4e2e7);
      }

      /* 5. On / Off Segmented Control */
      .segmented-power {
        width: 100%;
      }

      .seg-btn {
        flex: 1 1 0;
        min-height: 52px;
        --m3e-connected-outer-radius: 26px;
        border: 0;
        background: var(--md-sys-color-surface-container-high, #292a2e);
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
        font-family: inherit;
        font-size: 14px;
        font-weight: 500;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }

      .seg-btn[aria-pressed='true'] {
        background: var(--md-sys-color-secondary-container, #40465c);
        color: var(--md-sys-color-on-secondary-container, #dbe1ff);
      }

      /* 6 & 7. Media Player + Single Selector */
      .media-stack {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }

      .player-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 0 8px;
      }

      .player-icon-btn {
        width: 48px;
        height: 48px;
        border: none;
        --m3e-icon-btn-pressed-radius: 14px;
        background: transparent;
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
      }

      .player-icon-btn:hover {
        background: color-mix(in srgb, currentColor 8%, transparent);
      }

      .player-circle-btn {
        width: 56px;
        height: 56px;
        border: none;
        --m3e-icon-btn-pressed-radius: 16px;
        background: var(--md-sys-color-surface-container-high, #292a2e);
        color: var(--md-sys-color-on-surface, #e4e2e7);
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
      }

      .player-circle-btn[aria-pressed='true'] {
        background: var(--md-sys-color-primary-container, #4c5c92);
        color: var(--md-sys-color-on-primary-container, #ced7ff);
      }

      /* 7 & 8. Selectors */
      .selector-pill {
        width: 100%;
        min-height: 66px;
        padding: 12px 16px;
        border: none;
        border-radius: 20px;
        background: var(--md-sys-color-surface-container-high, #292a2e);
        color: var(--md-sys-color-on-surface, #e4e2e7);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        text-align: left;
        font-family: inherit;
        cursor: pointer;
        transition:
          transform var(--m3e-spring-spatial-fast),
          background-color var(--m3e-spring-effects-fast);
      }

      .selector-pill:active {
        transform: scale(0.98);
      }

      .selector-text {
        display: flex;
        flex-direction: column;
        min-width: 0;
        gap: 2px;
      }

      .selector-title {
        font-size: 14.5px;
        font-weight: 600;
        line-height: 18px;
        color: var(--md-sys-color-on-surface, #e4e2e7);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .selector-value {
        font-size: 14px;
        font-weight: 400;
        line-height: 20px;
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .selectors-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 12px;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-custom-popup': M3ECustomPopup;
  }
}
