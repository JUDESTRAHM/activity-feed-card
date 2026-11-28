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

| Option | Default | Description |
| --- | --- | --- |
| `title` | `Activity` | Card title. Empty string hides it. |
| `entities` | `[]` | Entity ids, or objects with `entity`, `name`, `icon`, `more_info_on_tap`. |
| `id_filter` | none | Regular expression. Every entity whose id matches is added. |
| `calendars` | `[]` | Calendar entities. `calendar` is accepted as an alias. |
| `days_ahead` | `7` | How many days ahead to show calendar events. `0` = today only (until midnight); `1` = today and tomorrow. |
| `show_notifications` | `true` | Include persistent notifications. |
| `max_item_count` | `20` | Maximum rows. |
| `show_icons` | `true` | Show the icon column. |
| `state_color` | `true` | Colour icons of active entities. |
| `more_info_on_tap` | `true` | Tap a row to open the entity dialog. |
| `show_empty` | `true` | When false the card hides itself with no rows. |
| `empty_text` | `Nothing to show` | Text for an empty card. |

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

## Coming from `home-feed-card`

The option names `title`, `entities`, `calendars`, `id_filter`, `max_item_count`, `show_empty`, `more_info_on_tap` and `state_color` carry over, so for simple setups you can change `type: custom:home-feed-card` to `type: custom:activity-feed-card`. Options this card does not implement (for example `card_id`, `multiple_items`, `content_template`) are ignored. This is an independent project and not affiliated with that card.

## Known limits

- The visual editor edits plain entity ids. Rows written in object form (custom name or icon) are kept in YAML; switch to the code editor for those.
- Tested with a mocked `hass` object in jsdom and headless Chromium. Not yet tested on a live Home Assistant install; please open an issue if something differs on yours.

## Development

```
npm install
npm test
```

## License

MIT
