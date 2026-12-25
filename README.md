# Material Native (`m3e-cards`) for Home Assistant

> [!NOTE]
> **AI-Assisted Project Notice:** This library was designed, iterated, and built with AI assistance around Google's **Material Design 3 Expressive (2025/2026)** and **Google Home** design language.

**Material Native** (`dist/m3e-cards.js`) is a lightweight, primitive-first suite of Lovelace cards, badges, and card features for Home Assistant written in **TypeScript + Lit**, with native integration for [`Nerwyn/material-you-utilities`](https://github.com/Nerwyn/material-you-utilities).

---

## Philosophy & Core Principles

- **Material 3 Expressive & Google Home–native:** Opaque tonal surfaces (`--md-sys-color-*`), state-driven shape morphing (`28px` squircle ↔ `9999px` pill), spring physics, and zero glassmorphism or arbitrary borders.
- **Primitive-first architecture:** All popups, sub-sheets, headers, selectors, collapsible sections, and controls share a single set of reusable Web Components and CSS primitives (`<m3e-dialog>`, `<m3e-sub-sheet>`, `<m3e-popup-header>`, `<m3e-option-selector>`, `<m3e-dynamic-icon>`, etc.).
- **Native Visual Editors:** Every card and badge ships with a GUI editor (with localized English/Italian labels and shared sub-editors for Header Settings, Dynamic Icon, and Alert Mode).
- **Material You Utilities integration:** Automatically inherits `card_type` (`elevated`, `filled`, `outlined`, `transparent`), contrast level, Light/Dark themes, and dynamic color schemes.
- **Home Assistant Card Features compatible:** `m3e-status-card` and `m3e-toggle-card` support native `<hui-card-features>` and `<hui-card-features-editor>` (requires Home Assistant `2025.2.0+`).

---

## Cross-Cutting System Features

### Content-Driven Mobile Popups & Bottom Sheets
- `<m3e-dialog>` uses `height: auto` on mobile (`<= 600px`) with zero fixed heights or arbitrary `78dvh`/`80dvh` caps.
- Content that fits below the status bar renders as a tight bottom sheet with zero internal scrolling; overflowing content automatically promotes to fullscreen (`100dvh`, `border-radius: 0`, Android Companion safe-area inset) with one-way hysteresis until closed.
- `<m3e-sub-sheet>` stays opaque (`opacity: 1`) during drag-to-dismiss and caps safely below the status bar (`calc(100dvh - var(--m3e-safe-top) - 56px)`).

### Customizable Popup Headers & Smart `History` Defaults
- `<m3e-popup-header>` and `<m3e-popup-header-editor>` let you customize, reorder, add, or remove header action buttons per card.
- Default `History` buttons (`action: 'm3e-history'`) are automatically included only where meaningful (`alarm_control_panel`, `lock`, `switch`, `input_boolean`, `climate`, `binary_sensor`, single `light`, `media_player`, and text/non-numeric `sensor`) and remain manually addable anywhere.

### Multi-State Activity History
- `<m3e-multistate-popup>` renders a Google Home–style **Activity** timeline grouped by day (*Today*, *Yesterday*, date) with compact period filter chips (`Today`, `Yesterday`, `7d`, `30d`).

### Dynamic Icons (13 Curated Material Symbols Rounded · Weight 500)
- `<m3e-dynamic-icon>` + `<m3e-dynamic-icon-editor>` (opt-in, right below **Header Settings**) provide 13 official `@material-symbols/svg-500` rounded dual-layer SVG icons (`viewBox="0 -960 960 960"`) with full-contrast `currentColor` parity and smooth progression (`320ms cubic-bezier(0.2, 0, 0, 1)`, respecting `prefers-reduced-motion`):
  `thermometer`, `water_drop`, `lightbulb`, `light_group`, `battery`, `blinds`, `speaker`, `wifi`, `bolt`, `soil_moisture`, `flame`, `sun`, `timer`.
- Supports native `0–100%` scales automatically, manual `min`/`max` for open-scale sensors, and opt-in **Long-Term Statistics** calibration (`auto_history: true`, `recorder/statistics_during_period` using `types: ['min', 'max']`, 1–30 days, 50ms micro-batching, 30-minute cache, and anti-jump `minSpan`).

### Alert Mode
- `<m3e-alert-mode-editor>` + `.m3e-alert-pulse` highlight cards with M3 tonal roles (`error`, `tertiary`, `primary`, `secondary`) and an optional GPU-composited breathing pulse when a monitored entity matches a condition (`==`, `!=`, `>`, `>=`, `<`, `<=`).

### Native Single & Multi Selectors
- `.m3e-selector-trigger` (`<m3e-single-selector>`) and `.m3e-selector-grid` provide consistent selector tiles, with automatic `select.*` discovery via `<m3e-device-selectors>` on toggle, generic status, and remote popups.

---

## Card, Badge & Feature Catalog

### Summary Table

| Name | Tag | Category | Visual Editor |
|---|---|---|---|
| **Status Card** | `custom:m3e-status-card` | Universal Tile & Modular Popups | Dedicated |
| **Light / Slider Card** | `custom:m3e-light-card` (`custom:m3e-slider-card`) | Lighting & Continuous Sliders | Schema + Header/Dynamic Icon |
| **Light Control** | `custom:m3e-light-control-card` | All On / All Off Segmented Control | Schema |
| **Light Group Card** | `custom:m3e-light-group-card` | Expandable Multi-Light Group | Schema + Header/Dynamic Icon |
| **Toggle Card** | `custom:m3e-toggle-card` | Switch / Outlet with Hold Popup | Dedicated |
| **Setting Button** | `custom:m3e-setting-button-card` | Android `MainSwitchBar` Toggle | Dedicated |
| **Scene / Button Card** | `custom:m3e-scene-card` | One-Tap Scene / Script / Button | Schema |
| **Thermostat Card** | `custom:m3e-thermostat-card` | Full-Width Climate Control | Schema + Header/Dynamic Icon |
| **Media Player** | `custom:m3e-media-player-card` | Rich Artwork Media Card + Popup | Schema + Header/Dynamic Icon |
| **Media Bar** | `custom:m3e-media-bar-card` | Compact Footer Media Bar | Schema + Header/Dynamic Icon |
| **Remote Card** | `custom:m3e-remote-card` | TV & Media Remote with Custom Controls | Dedicated |
| **Assist & Mode Bar** | `custom:m3e-assist-card` | Voice Assist Bar + Mode Selector | Schema |
| **At a Glance Strip** | `custom:m3e-glance-card` | Scrollable Summary Badge Strip | Dedicated |
| **People Glance** | `custom:m3e-people-card` | Person Presence & Live Map | Dedicated |
| **Find Devices** | `custom:m3e-find-card` | SmartThings Find Map, Carousel & Location History | Dedicated |
| **Camera Live** | `custom:m3e-camera-card` | Live Camera Preview & Split-Pane State/Detection Timeline | Dedicated |
| **Mealie Recipes** | `custom:m3e-mealie-card` | Mealie Recipe Browser, Servings Scaler & Fullscreen Cooking Mode | Dedicated |
| **Goal Card** | `custom:m3e-goal-card` | Sleep Duration & Stages / Generic Goal Tracker with Connected Stepper & Dashed Typical Ranges | Dedicated |
| **Stack** | `custom:m3e-stack-card` | Compact Multi-Sensor Comparison | Dedicated |
| **Distribution Card** | `custom:m3e-distribution-card` | Energy / Multi-Entity Breakdown | Dedicated |
| **History Card** | `custom:m3e-history-card` | Interactive `D/W/M/3M/Y` History Chart | Schema |
| **Timeline Track** | `custom:m3e-timeline-card` | 24h Binary Sensor Timeline | Dedicated |
| **Multi-State Timeline** | `custom:m3e-multistate-timeline-card` | Vertical Multi-State Activity Feed | Dedicated |
| **Plant Card** | `custom:m3e-plant-card` | Plant Telemetry & Care Popup | Dedicated |
| **Photo Gallery Carousel** | `custom:m3e-gallery-card` | M3 Expressive Photo Carousel | Dedicated |
| **Transit Departures** | `custom:m3e-transit-card` | GTFS2 Stops, Journeys & Live Map | Dedicated |
| **Train Station Board** | `custom:m3e-train-card` | MyTreno / ViaggiaTreno Departures | Dedicated |
| **Alarm Card** | `custom:m3e-alarm-card` | Alexa Media Player Alarms | Dedicated |
| **Timer Card** | `custom:m3e-timer-card` | HA / Voice / Alexa / Google Timers | Dedicated |
| **To-do Card** | `custom:m3e-todo-card` | Collapsible Lists & Swipe Actions | Dedicated |
| **Calendar Card** | `custom:m3e-calendar-card` | Agenda & Month Calendar | Dedicated |
| **Pop-up Card** | `custom:m3e-popup-card` | Trigger Tile for Custom Multi-Card Popups | Dedicated |
| **Tabs Card** | `custom:m3e-tabs-card` | Segmented Tabbed Container | Dedicated |
| **Swipe Card** | `custom:m3e-swipe-card` | Horizontal Swipe Container (M3E Liquid Bubble / Elastic Worm) | Dedicated |
| **Status Badge** | `custom:m3e-status-badge` | Unified `48px` Header/Section Badge | Schema |
| **Timeline Feature** | `custom:m3e-timeline-feature` | Card Feature (`binary_sensor` 24h bar) | Feature Editor |
| **Selector Feature** | `custom:m3e-selector-feature` | Card Feature (`select` / `input_select`) | Feature Editor |

---

### Core Control Cards

#### Status Card (`custom:m3e-status-card`)
Universal tile with auto-detected sibling telemetry, Card Features, Alert Mode, Dynamic Icon, `show_chevron`, and specialized popups (`sensor`, `selector`, `climate`, `remote`, `media`, `power_strip`, `plant`, `alarm` / Alarmo, Portainer container, and `custom`).
- **Media popup:** Artwork card, volume pill slider, auto-detected `Open remote` (when the device exposes an active `remote.*`), smart Cast button (`Stop casting` when actively casting, `Cast my audio` on idle Cast + Android only), and `Open [Integration]` in-app navigation.

```yaml
type: custom:m3e-status-card
entity: sensor.living_room_temperature
show_chevron: true
dynamic_icon:
  enabled: true
  icon: auto
```

#### Light / Slider Card (`custom:m3e-light-card` / `custom:m3e-slider-card`)
Tap to toggle, horizontal drag to dim/scrub, hold to open the vertical capsule popup (`<m3e-light-control>`) with adaptive Scenes / Effects / Color picker and swatches.

```yaml
type: custom:m3e-light-card
entity: light.kitchen_lamp
use_light_color: true
card_style: default
```

#### Light Control (`custom:m3e-light-control-card`)
Dual-choice `All on | All off` pill switch controlling specific entities or all lights when `entities` is omitted.

```yaml
type: custom:m3e-light-control-card
label_on: All on
label_off: All off
```

#### Light Group Card (`custom:m3e-light-group-card`)
Master brightness bar with expandable 2-column grid of child lights and desktop master-detail side pane.

```yaml
type: custom:m3e-light-group-card
entity: light.living_room_group
```

#### Toggle Card (`custom:m3e-toggle-card`)
One-tap toggle for switches, outlets, fans, locks, covers, and booleans; hold opens the vertical capsule control (`<m3e-toggle-control>`) with sibling power telemetry and device selectors.

```yaml
type: custom:m3e-toggle-card
entity: switch.desk_lamp
```

#### Setting Button (`custom:m3e-setting-button-card`)
Android Settings `MainSwitchBar`–style pill toggle with morphing switch and haptic feedback.

```yaml
type: custom:m3e-setting-button-card
entity: input_boolean.guest_mode
name: Guest mode
```

#### Scene / Button Card (`custom:m3e-scene-card`)
One-tap tile for `scene.*`, `script.*`, and `button.*` with sparkle icon and animated confirmation state.

```yaml
type: custom:m3e-scene-card
entity: scene.movie_night
```

#### Thermostat Card (`custom:m3e-thermostat-card`)
Full-width Google Home thermostat card with `−` / `+` pill controls, semantic heat/cool colors, and 270° climate dial popup (`<m3e-climate-dial>`).

```yaml
type: custom:m3e-thermostat-card
entity: climate.living_room
outdoor_entity: sensor.outdoor_temperature
```

---

### Media, Remote & Voice

#### Media Player (`custom:m3e-media-player-card`)
Artwork-tinted media player card with dynamic HCT palette extraction (`artwork-color.ts`) and full Now Playing / Cast popup (`<m3e-media-popup>`).

```yaml
type: custom:m3e-media-player-card
entity: media_player.living_room_speaker
dynamic_color: true
```

#### Media Bar (`custom:m3e-media-bar-card`)
Compact footer media bar with squircle artwork, smooth marquee metadata, Cast/source picker, and Play/Pause button.

```yaml
type: custom:m3e-media-bar-card
entity: media_player.living_room_speaker
show_cast: true
hide_when_inactive: false
```

#### Remote Card (`custom:m3e-remote-card`)
Touchpad/D-pad, volume rocker, transport controls, custom segmented toggles, and Single/Multi device selectors.

```yaml
type: custom:m3e-remote-card
entity: media_player.living_room_tv
remote_entity: remote.living_room_tv
```

#### Assist & Mode Bar (`custom:m3e-assist-card`)
"Ask Home" voice/chat launcher paired with an optional `input_select` / `select` mode button.

```yaml
type: custom:m3e-assist-card
entity: input_select.home_mode
placeholder: Ask Home
```

---

### Telemetry, History & Lifestyle

#### At a Glance Strip (`custom:m3e-glance-card`)
Horizontally scrollable summary strip with continuous edge-fade and unified `48px` circular/pill badges.

```yaml
type: custom:m3e-glance-card
transparent: true
items:
  - entity: weather.home
    name: Home
    unit: "°"
```

#### People Glance (`custom:m3e-people-card`)
Person/tracker presence strip (`scroll`, `row`, or `list` layout) with live map popup.

```yaml
type: custom:m3e-people-card
layout: row
items:
  - entity: person.alex
```

#### Stack (`custom:m3e-stack-card`)
Compact multi-sensor comparison card (e.g., indoor temperatures) with `tabular-nums` alignment.

```yaml
type: custom:m3e-stack-card
title: Indoor temperatures
items:
  - entity: climate.living_room
    name: Living room
  - entity: sensor.bedroom_temperature
    name: Bedroom
```

#### Distribution Card (`custom:m3e-distribution-card`)
Proportional breakdown bar and detail popup for energy, power, or multi-sensor groups.

```yaml
type: custom:m3e-distribution-card
title: Power usage
entities:
  - entity: sensor.kitchen_power
  - entity: sensor.office_power
```

#### History Card (`custom:m3e-history-card`)
Interactive `D / W / M / 3M / Y` history chart card powered by `<m3e-history-chart>`.

```yaml
type: custom:m3e-history-card
entity: sensor.living_room_temperature
```

#### Timeline Track (`custom:m3e-timeline-card`) & Multi-State Timeline (`custom:m3e-multistate-timeline-card`)
24h binary sensor state timeline (`m3e-timeline-card`) and vertical continuous multi-state activity feed (`m3e-multistate-timeline-card`).

```yaml
type: custom:m3e-timeline-card
entity: binary_sensor.front_door
```

```yaml
type: custom:m3e-multistate-timeline-card
entity: sensor.washing_machine_state
```

#### Plant Card (`custom:m3e-plant-card`)
Plant monitoring card with moisture, illuminance, conductivity, temperature, and detailed `<m3e-plant-popup>`.

```yaml
type: custom:m3e-plant-card
entity: plant.monstera
```

#### Photo Gallery Carousel (`custom:m3e-gallery-card`)
M3 Expressive multi-browse photo carousel with fullscreen viewer.

```yaml
type: custom:m3e-gallery-card
entities:
  - camera.front_door
```

---

### Transit, Alarms, Timers, Tasks & Layout

#### Transit Departures (`custom:m3e-transit-card`)
Public transit board for [`vingerha/gtfs2`](https://github.com/vingerha/gtfs2):
- **Stops tab:** Up to 5 collapsible GTFS2 stop/vicinity sensors with upcoming departures and live vehicle labels.
- **Journeys tab:** Line & destination filter chips, previous departures toggle, and multi-leg trip planner.
- **Live Map (`<ha-map>`):** Full stop dots along route polylines, M3 bus markers with computed directional arrows and vehicle ID pills, and stop-name tap banners.

```yaml
type: custom:m3e-transit-card
title: Bus
stops:
  - entity: sensor.gtfs_nearby_stop
entities:
  - sensor.gtfs_line_447
```

#### Train Station Board (`custom:m3e-train-card`)
Live station departures/arrivals board designed for Italian rail sensors (`MyTreno` / ViaggiaTreno).

```yaml
type: custom:m3e-train-card
entity: sensor.mytreno_milano_centrale
```

#### Alarm Card (`custom:m3e-alarm-card`)
Alexa Media Player alarm carousel with toggle, create, **edit (`alexa_media.update_alarm`)**, **skip next (`alexa_media.skip_next_alarm`)**, and delete actions.

```yaml
type: custom:m3e-alarm-card
entity: sensor.bedroom_echo_next_alarm
```

#### Timer Card (`custom:m3e-timer-card`)
Unified countdown carousel supporting Home Assistant `timer.*`, Voice Assist, Alexa, and Google Home timers.

```yaml
type: custom:m3e-timer-card
include_ha_timers: true
```

#### To-do Card (`custom:m3e-todo-card`) & Calendar Card (`custom:m3e-calendar-card`)
Collapsible M3 to-do lists with swipe actions (`m3e-todo-card`) and agenda/month calendar (`m3e-calendar-card`).

```yaml
type: custom:m3e-todo-card
entities:
  - todo.shopping_list
```

```yaml
type: custom:m3e-calendar-card
entities:
  - calendar.family
```

#### Pop-up Card (`custom:m3e-popup-card`) & Tabs Card (`custom:m3e-tabs-card`)
Trigger tile opening a multi-card `<m3e-dialog>` (`m3e-popup-card`) and segmented tabbed container (`m3e-tabs-card`).

```yaml
type: custom:m3e-tabs-card
tabs:
  - label: Lights
    cards:
      - type: custom:m3e-light-card
        entity: light.living_room
```

#### Status Badge (`custom:m3e-status-badge`) & Card Features
Unified `48px` (`--m3e-badge-height`) badge supporting glance, icon-only, pill progress, circular progress ring, and Dynamic Icons. Plus `custom:m3e-timeline-feature` and `custom:m3e-selector-feature` for Home Assistant Card Features.

```yaml
type: custom:m3e-status-badge
entity: sensor.phone_battery
badge_style: circular_progress
```

---

## Installation (Manual)

> *HACS packaging and release automation will be added in a future stabilization milestone.*

1. Copy `dist/m3e-cards.js` into your Home Assistant `/config/www/m3e-cards/` directory.
2. In Home Assistant, go to **Settings → Dashboards → Resources → Add Resource**:
   - **URL:** `/local/m3e-cards/m3e-cards.js`
   - **Resource type:** `JavaScript Module`
3. Hard-refresh your browser or reload the Home Assistant Companion App.

### Development Commands

```bash
npm install
npm run typecheck   # TypeScript type-checking (no bundle output)
npm run audit:m3e   # Architectural & anti-regression static checks
npm run build       # Production single-bundle build (dist/m3e-cards.js)
npm run test:ui     # Playwright visual & layout verification suite
```

---

## Architecture Overview

- `src/components/`: Reusable M3E Web Component primitives (`<m3e-dialog>`, `<m3e-sub-sheet>`, `<m3e-popup-header>`, `<m3e-option-selector>`, `<m3e-single-selector>`, `<m3e-device-selectors>`, `<m3e-dynamic-icon>`, `<m3e-light-control>`, `<m3e-toggle-control>`, `<m3e-climate-dial>`, `<m3e-setting-button>`, etc.).
- `src/styles/`: Single source of truth for M3E tokens, dialog shells (`m3e-tokens.ts`), and shared component primitives (`m3e-primitives.ts`).
- `src/controllers/`: Shared Lit reactive controllers (`GestureController`, `OptimisticStateController`).
- `src/utils/`: Shared engines for dialog motion, scroll locking, continuous edge-fade, haptics, header defaults, Alert Mode, Cast support, GTFS2 parsing, and Dynamic Icon long-term statistics.
- `src/editors/`: Lazy-loaded visual editors and reusable sub-editors (`<m3e-popup-header-editor>`, `<m3e-alert-mode-editor>`, `<m3e-dynamic-icon-editor>`, `defineSchemaHeaderEditor`).

---

## Dependencies, Credits & Inspirations

### Dependencies
- **Runtime:** [`lit`](https://lit.dev/) (`^3.3.3`)
- **Build / Dev:** [`@poupe/material-color-utilities`](https://github.com/poupe-ui/material-color-utilities) (`^0.4.1`, aliased as `@material/material-color-utilities`), `typescript` (`^5.8.3`), `vite` (`^6.3.5`), `@playwright/test` (`^1.66.0`).

### Design Systems & Community Inspirations
- **Google Material Design 3 & Material 3 Expressive (2025/2026)** and **Material Symbols Rounded**
- **Google Home** Android UI & **Android Settings** (`MainSwitchBar`)
- [`Nerwyn/material-you-utilities`](https://github.com/Nerwyn/material-you-utilities) — Material You dynamic theming tokens for Home Assistant
- [`Pulpyyyy/gtfs2-live-card`](https://github.com/Pulpyyyy/gtfs2-live-card) — GTFS2 GeoJSON conventions and transit map visualization
- [`nutteloost/simple-swipe-card`](https://github.com/nutteloost/simple-swipe-card) — Swipe container ergonomics, visibility conditions, and state synchronization inspiration for `m3e-swipe-card`
- [`vingerha/gtfs2`](https://github.com/vingerha/gtfs2), [`alandtse/alexa_media_player`](https://github.com/alandtse/alexa_media_player), [`nielsfaber/alarmo`](https://github.com/nielsfaber/alarmo), and [`Olen/homeassistant-plant`](https://github.com/Olen/homeassistant-plant) — optional Home Assistant integrations supported natively by dedicated cards/popups.
