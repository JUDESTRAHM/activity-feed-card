# Activity Feed Card

A Lovelace card for Home Assistant that shows one timeline of what just happened: entity changes, upcoming calendar events and persistent notifications. No dependencies, one JavaScript file, a visual editor included.

![Activity Feed Card](https://raw.githubusercontent.com/JUDESTRAHM/lovelace-activity-feed-card/main/screenshot.png)

_The screenshot is rendered from a mocked `hass` object in a test page (see `test/`)._

## Install

HACS: open HACS, search for "Activity Feed Card" under Frontend, download, reload the browser.

Manual: copy `activity-feed-card.js` to `config/www/`, then add a dashboard resource `/local/activity-feed-card.js` of type `JavaScript module`.

## Use

Add the card from the dashboard card picker ("Activity Feed Card") and use the visual editor, or in YAML:

```yaml
type: custom:activity-feed-card
title: Home activity
entities:
  - binary_sensor.front_door
  - entity: lock.back_door
    name: Back door
    more_info_on_tap: false
calendars:
  - calendar.family
id_filter: ^binary_sensor\.motion_
max_item_count: 20
```

### Card options

| Option | Default | Description |
| --- | --- | --- |
| `title` | `Activity` | Card title. Empty string hides it. |
| `entities` | `[]` | Entity ids, or objects (see below). |
| `id_filter` | none | Regular expression. Every entity whose id matches is added. |
| `calendars` | `[]` | Calendar entities. `calendar` is accepted as an alias. |
| `days_ahead` | `7` | Days ahead to show calendar events. `0` = today only (until midnight); `1` = today and tomorrow. `calendar_days_forward` is accepted as an alias (used only when `days_ahead` is not set). |
| `calendar_days_back` | `0` | Include calendar events starting this many days before today. |
| `calendar_time_format` | `relative` | `relative`, `date`, `time` or `datetime` for calendar and notification times. |
| `show_notifications` | `true` | Include persistent notifications. |
| `notification_filter` | none | Regular expression matched against notification ids. Only matching notifications are shown. |
| `show_notification_title` | `true` | Set `false` to show only the message of a notification. |
| `max_item_count` | `20` | Maximum rows. |
| `max_height` | none | CSS height (`20em`, `300px`); the list scrolls inside it. |
| `scrollbars_enabled` | `true` | `false` clips instead of scrolling when `max_height` is set. |
| `compact_mode` | `false` | One line per row: title and text side by side, tighter padding. |
| `show_icons` | `true` | Show the icon column. |
| `state_color` | `true` | Colour icons of active entities. |
| `more_info_on_tap` | `true` | Tap a row to open the entity dialog. |
| `state_map` | none | Map state values to display text for every entity, for example `{on: Open}`. |
| `show_empty` | `true` | When false the card hides itself with no rows. |
| `empty_text` | `Nothing to show` | Text for an empty card. |

### Entity options (inside `entities:`)

| Option | Default | Description |
| --- | --- | --- |
| `entity` | required | Entity id. |
| `name`, `icon` | friendly name, auto | Overrides. |
| `attribute` | none | Show this attribute instead of the state. |
| `content_template` | none | Row text, for example `{{display_name}} arrived at {{state}} ({{latitude}})`. Placeholders: `display_name`, `state` (after `state_map`), `raw_state`, and any attribute name. Plain text only (no Markdown or Jinja). |
| `state_map` | none | Map states to display text, for example `{not_home: Unknown destination}`. |
| `exclude_states` | none | List of states that are not shown, for example `["off", "unknown"]`. |
| `include_history` | `false` | Show the last states from the past 24 hours instead of only the current one (needs the recorder). `unknown` entries are dropped. |
| `max_history` | `3` | How many history rows. |
| `remove_repeats` | `true` | Collapse consecutive identical states in the history. |
| `format` | `relative` | `relative`, `date`, `time` or `datetime`. |
| `more_info_on_tap` | card setting | Per-entity override. |
| `multiple_items`, `list_attribute`, `timestamp_property`, `max_items` | off, -, entity change time, `5` | Expand a list attribute (like a Reddit sensor's `posts`) into several rows; `content_template` uses each item's properties, e.g. `{{title}}`. A numeric timestamp is read as Unix seconds. |

Automations show when they last triggered (`last_triggered`) and are skipped if they never have. `timestamp` sensors use their state as the time.

Rows are sorted by timestamp, newest first. Entity rows use the entity's `last_changed`, notifications use their creation time, calendar events use their start time (so upcoming events sit at the top).

## Example dashboard

A small sample view you can paste into the raw configuration editor (replace the placeholder entity ids with your own):

```yaml
title: Front door
path: front-door
type: sections
max_columns: 2
sections:
  - type: grid
    cards:
      - type: tile
        entity: lock.front_door
      - type: tile
        entity: binary_sensor.front_door
      - type: entities
        title: Status
        entities:
          - binary_sensor.front_door_motion
          - lock.front_door
  - type: grid
    cards:
      - type: custom:activity-feed-card
        title: Recent
        entities:
          - binary_sensor.front_door
          - lock.front_door
        id_filter: ^binary_sensor\.front_door_
        max_item_count: 8
        show_icons: true
        show_empty: false
        show_notifications: false
```

8 more ready-made views (living room, bedroom, kitchen, cameras, security, energy, mobile) are in the Home Dashboard Layout Pack ($9): https://dashpack.judestrahm.workers.dev/

Free dashboard guides with copy-paste YAML: https://dashpack.judestrahm.workers.dev/guides/

## Coming from `home-feed-card`

Change `type: custom:home-feed-card` to `type: custom:activity-feed-card`, remove the old resource and check the card. These carry over with the same names and meaning: `title`, `entities` (as ids or objects), `calendars`, `calendar_days_back`, `calendar_days_forward`, `calendar_time_format`, `show_empty`, `max_item_count`, `max_height`, `scrollbars_enabled`, `compact_mode`, `show_icons`, `show_notification_title`, `more_info_on_tap`, `state_color`, and per entity `name`, `icon`, `attribute`, `content_template`, `state_map`, `exclude_states`, `include_history`, `max_history`, `remove_repeats`, `format`, `multiple_items`, `list_attribute`, `timestamp_property` and `max_items`.

Differences you should know about:

- `id_filter` here selects entities by entity id. In home-feed-card it filtered notifications by notification id. Rename it to `notification_filter` for that purpose.
- `more_info_on_tap` defaults to `true` here (it was `false` there), and `state_color` defaults to `true`. Set them explicitly if you want the old look.
- `unknown` is not excluded by default for current states; add `exclude_states: ["unknown"]` if you want that. `unknown` is always dropped from history rows.
- `max_item_count` defaults to 20, not unlimited.
- Not implemented, ignored if present: `card_id`, `exact_durations`, `detail_template`, the `total` time format, dismissing notifications from the card, Markdown or Jinja in templates, and the extra `device_class` based state names.
- This is an independent project and not affiliated with that card.

## Known limits

- The visual editor edits plain entity ids. Rows written in object form (custom name or icon) are kept in YAML; switch to the code editor for those.
- Tested with a mocked `hass` object in jsdom (37 tests) and, since 1.1.1, on a real Home Assistant 2026.11 instance in headless Chromium: persistent notifications (live subscription), a local calendar with timed and all-day events (`days_ahead` 0 and 7), `include_history` from the recorder, `exclude_states`, `state_map`, `content_template`, `notification_filter`, `compact_mode`, `max_height`, and the editor's config-changed output. In that headless setup Home Assistant's own entity pickers inside `ha-form` did not render (the same happens for a plain `ha-form`), so the editor's pickers were not visually verified; the form wiring and emitted config were. Please open an issue if something differs on yours.

## More cards by the same author

- [lovelace-room-banner-card](https://github.com/JUDESTRAHM/lovelace-room-banner-card): Home Assistant Lovelace card: a linkable room banner with a heading and live entity glances. Dependency-free, with a visual editor (in HACS default)
- [lovelace-glance-weather-card](https://github.com/JUDESTRAHM/lovelace-glance-weather-card): A compact Home Assistant weather card: condition, temperature, high/low and a few details, with a visual editor (in HACS default)
- [lovelace-round-sensor-card](https://github.com/JUDESTRAHM/lovelace-round-sensor-card): Circular gauge card for Home Assistant: one sensor as a ring with color stops. Maintained replacement for circle-sensor-card (in HACS default)
- [lovelace-camera-wall-card](https://github.com/JUDESTRAHM/lovelace-camera-wall-card): Lovelace camera card: one big camera plus thumbnails, jumps to the camera with motion. Visual editor, no dependencies (in HACS default)
- [lovelace-board-monitor-card](https://github.com/JUDESTRAHM/lovelace-board-monitor-card): Status card for single-board computers reporting over MQTT: temperature, CPU, memory, disk, OS, updates (in HACS default)
- [lovelace-entity-panel-card](https://github.com/JUDESTRAHM/lovelace-entity-panel-card): Shows the controls of an entity's more-info dialog inline as a Home Assistant card (in HACS default)
- [lovelace-zha-device-table-card](https://github.com/JUDESTRAHM/lovelace-zha-device-table-card): Sortable table of ZHA (Zigbee) devices with LQI, RSSI, availability and last seen for Home Assistant dashboards (in HACS default)
- [lovelace-desk-height-card](https://github.com/JUDESTRAHM/lovelace-desk-height-card): Sit/stand desk card for Home Assistant: live height, animated desk drawing, up/down/stop and height presets. Replaces the unmaintained linak-desk-card (in HACS default)
- [lovelace-energy-wheel-card](https://github.com/JUDESTRAHM/lovelace-energy-wheel-card): Home Assistant card: solar, grid, home and battery as a wheel of animated arrows, with power, energy and money views (HACS custom repository; default listing pending)
- [lovelace-light-controls-row](https://github.com/JUDESTRAHM/lovelace-light-controls-row): Home Assistant entities-card row for lights: toggle, brightness, color temperature, color sliders, picker and buttons (HACS custom repository; default listing pending)
- [lovelace-media-shelf-card](https://github.com/JUDESTRAHM/lovelace-media-shelf-card): Home Assistant card: browse playlists or albums of a media player as a cover grid, pick the speaker, tap to play (HACS custom repository; default listing pending)
- [lovelace-light-popup-sheet-card](https://github.com/JUDESTRAHM/lovelace-light-popup-sheet-card): Home Assistant light tile that opens a full-screen sheet with a big brightness slider and action buttons. Replaces the unmaintained light-popup-card (HACS custom repository; default listing pending)
- [Card Gate](https://github.com/JUDESTRAHM/lovelace-card-gate): put any card behind a password or confirm tap.
- [Radio Picker Card](https://github.com/JUDESTRAHM/lovelace-radio-picker-card): radio station picker.

## Development

```
npm install
npm test
```

## License

MIT
