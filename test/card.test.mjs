import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { mockHass } from "./fixtures.mjs";

const dom = new JSDOM("<!doctype html><body></body>", { pretendToBeVisual: true });
for (const k of ["window", "document", "HTMLElement", "customElements", "CustomEvent", "Event"]) {
  Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true });
}
const mod = await import("../activity-feed-card.js");
const tick = () => new Promise((r) => setTimeout(r, 20));
const make = async (config, hass = mockHass()) => {
  const el = document.createElement("activity-feed-card");
  document.body.appendChild(el);
  el.setConfig(config);
  el.hass = hass;
  await tick();
  return el;
};
const rows = (el) => [...el.shadowRoot.querySelectorAll(".row")];
const titles = (el) => rows(el).map((r) => r.querySelector(".title").textContent);

test("registers element and customCards entry", () => {
  assert.ok(customElements.get("activity-feed-card"));
  assert.ok(window.customCards.some((c) => c.type === "activity-feed-card"));
});

test("renders listed entities newest first with state text", async () => {
  const el = await make({ entities: ["binary_sensor.front_door", "binary_sensor.hallway_motion", "sensor.living_room_temperature"], show_notifications: false });
  assert.deepEqual(titles(el), ["Front door", "Hallway motion", "Living room"]);
  assert.match(rows(el)[1].textContent, /Clear/);
  assert.match(rows(el)[2].textContent, /21\.4 °C/);
  assert.match(rows(el)[0].querySelector("time").textContent, /3 minutes ago/);
});

test("id_filter pulls matching entities and skips others", async () => {
  const el = await make({ id_filter: "^binary_sensor\\.", show_notifications: false });
  assert.equal(rows(el).length, 3);
  assert.ok(!titles(el).includes("Unrelated"));
});

test("no duplicate when entity is listed and also matches id_filter", async () => {
  const el = await make({ entities: ["binary_sensor.front_door"], id_filter: "front_door", show_notifications: false });
  assert.equal(rows(el).length, 1);
});

test("persistent notifications and calendar events appear", async () => {
  const el = await make({ calendars: ["calendar.family"], entities: ["lock.back_door"] });
  await tick();
  const t = titles(el);
  assert.ok(t.includes("Update available"));
  assert.ok(t.includes("Trash pickup"));
  assert.ok(t.includes("Dentist"));
  assert.equal(t[0], "Dentist");
});

test("single calendar string and singular key accepted", async () => {
  const el = await make({ calendar: "calendar.family", show_notifications: false });
  await tick();
  assert.ok(titles(el).includes("Trash pickup"));
});

test("max_item_count limits rows", async () => {
  const el = await make({ id_filter: ".", max_item_count: 2, show_notifications: false });
  assert.equal(rows(el).length, 2);
});

test("show_empty false hides the card; true shows empty text", async () => {
  const hidden = await make({ entities: ["sensor.does_not_exist"], show_empty: false, show_notifications: false });
  assert.equal(hidden.style.display, "none");
  const shown = await make({ entities: ["sensor.does_not_exist"], show_notifications: false, empty_text: "Quiet" });
  assert.match(shown.shadowRoot.textContent, /Quiet/);
});

test("tap fires hass-more-info with entity id; disabled per entity", async () => {
  const el = await make({ entities: ["binary_sensor.front_door", { entity: "light.kitchen", more_info_on_tap: false }], show_notifications: false });
  let got;
  el.addEventListener("hass-more-info", (e) => (got = e.detail.entityId));
  rows(el)[0].click();
  assert.equal(got, "binary_sensor.front_door");
  const kitchen = rows(el).find((r) => r.textContent.includes("Kitchen"));
  assert.equal(kitchen.getAttribute("role"), null);
});

test("escapes HTML in notification text", async () => {
  const hass = mockHass();
  hass.connection.subscribeMessage = async (cb) => {
    cb({ type: "current", notifications: { x: { notification_id: "x", title: "<img src=x onerror=alert(1)>", message: "a&b", created_at: new Date().toISOString() } } });
    return () => {};
  };
  const el = await make({ entities: [] }, hass);
  assert.equal(el.shadowRoot.querySelector("img"), null);
  assert.match(el.shadowRoot.textContent, /<img src=x/);
});

test("a failing calendar does not blank the card", async () => {
  const hass = mockHass({ callApi: async () => { throw new Error("boom"); } });
  const el = await make({ calendars: ["calendar.x"], entities: ["lock.back_door"], show_notifications: false }, hass);
  await tick();
  assert.deepEqual(titles(el), ["Back door lock"]);
});

test("invalid configs throw readable errors", () => {
  const el = document.createElement("activity-feed-card");
  assert.throws(() => el.setConfig(null), /Invalid configuration/);
  assert.throws(() => el.setConfig({ id_filter: "(" }), /regular expression/);
  assert.throws(() => el.setConfig({ entities: [{ name: "x" }] }), /entity id/);
  assert.throws(() => el.setConfig({ entities: "light.a" }), /list/);
});

test("license key is accepted and ignored (no paywall)", async () => {
  const el = await make({ entities: ["lock.back_door"], license: "ABC", show_notifications: false });
  assert.equal(rows(el).length, 1);
});

test("relativeTime", () => {
  const n = new Date("2026-01-01T12:00:00Z");
  assert.match(mod.relativeTime(new Date(n - 2 * 3600000), n), /2 hours ago/);
  assert.match(mod.relativeTime(new Date(+n + 2 * 86400000), n), /in 2 days/);
});

test("editor emits config-changed", async () => {
  const ed = document.createElement("activity-feed-card-editor");
  ed.setConfig({ entities: [{ entity: "light.kitchen" }] });
  let cfg;
  ed.addEventListener("config-changed", (e) => (cfg = e.detail.config));
  const form = ed.querySelector("ha-form");
  assert.deepEqual(form.data.entities, ["light.kitchen"]);
  form.dispatchEvent(new CustomEvent("value-changed", { detail: { value: { title: "T", entities: ["light.kitchen"] } } }));
  assert.equal(cfg.title, "T");
});


test("days_ahead: 0 means today only (end = local midnight tonight), not the 7-day default", async () => {
  const paths = [];
  const hass = mockHass({ callApi: async (m, p) => { paths.push(p); return []; } });
  await make({ calendars: ["calendar.family"], entities: [], days_ahead: 0, show_notifications: false }, hass);
  await tick();
  assert.equal(paths.length, 1);
  const end = new Date(decodeURIComponent(paths[0].match(/end=([^&]+)/)[1]));
  const midnight = new Date(); midnight.setHours(24, 0, 0, 0);
  assert.equal(end.getTime(), midnight.getTime());
});

test("days_ahead: 1 runs through the end of tomorrow; missing uses 7", async () => {
  const paths = [];
  const hass = mockHass({ callApi: async (m, p) => { paths.push(p); return []; } });
  await make({ calendars: ["calendar.family"], entities: [], days_ahead: 1, show_notifications: false }, hass);
  await make({ calendars: ["calendar.family"], entities: [], show_notifications: false }, hass);
  await tick();
  const ends = paths.map((p) => new Date(decodeURIComponent(p.match(/end=([^&]+)/)[1])).getTime());
  const m1 = new Date(); m1.setHours(24, 0, 0, 0); m1.setDate(m1.getDate() + 1);
  const m7 = new Date(); m7.setHours(24, 0, 0, 0); m7.setDate(m7.getDate() + 7);
  assert.deepEqual(ends, [m1.getTime(), m7.getTime()]);
});


// ---- 1.1.0: home-feed-card parity ----
const texts = (el) => rows(el).map((r) => r.querySelector(".text")?.textContent ?? "");
const hassWith = (states, extra = {}) => { const h = mockHass(extra); Object.assign(h.states, states); return h; };
const ST = (state, attributes = {}, m = 5) => ({ state, attributes, last_changed: new Date(Date.now() - m * 60000).toISOString() });

test("exclude_states hides matching states", async () => {
  const el = await make({ show_notifications: false, entities: [{ entity: "binary_sensor.front_door", exclude_states: ["on"] }, "binary_sensor.hallway_motion"] });
  assert.deepEqual(titles(el), ["Hallway motion"]);
});
test("state_map renames states (entity and top level)", async () => {
  const el = await make({ show_notifications: false, entities: [{ entity: "lock.back_door", state_map: { locked: "Secured" } }, "binary_sensor.front_door"], state_map: { on: "Open!" } });

  assert.ok(texts(el).includes("Secured"));
  assert.ok(texts(el).includes("Open!"));
});
test("attribute shows an attribute instead of the state", async () => {
  const h = hassWith({ "sensor.phone": ST("home", { battery: 83 }) });
  const el = await make({ show_notifications: false, entities: [{ entity: "sensor.phone", attribute: "battery" }] }, h);
  assert.equal(texts(el)[0], "83");
});
test("content_template renders display_name, state and attributes", async () => {
  const h = hassWith({ "device_tracker.me": ST("not_home", { friendly_name: "Me", latitude: 1.5 }) });
  const el = await make({ show_notifications: false, entities: [{ entity: "device_tracker.me", content_template: "{{display_name}} is {{state}} at {{latitude}}", state_map: { not_home: "away" } }] }, h);
  assert.equal(titles(el)[0], "Me is away at 1.5");
});
test("content_template output is escaped", async () => {
  const h = hassWith({ "sensor.x": ST("1", { friendly_name: "<img src=x onerror=1>" }) });
  const el = await make({ show_notifications: false, entities: [{ entity: "sensor.x", content_template: "{{display_name}}" }] }, h);
  assert.equal(el.shadowRoot.querySelector("img"), null);
});
test("include_history shows past states, drops unknown and repeats, honors max_history", async () => {
  const t = (m) => new Date(Date.now() - m * 60000).toISOString();
  const calls = [];
  const h = mockHass({ callApi: async (method, path) => {
    calls.push(path);
    if (path.startsWith("history/period/")) return [[
      { state: "off", last_changed: t(300) }, { state: "unknown", last_changed: t(200) }, { state: "off", last_changed: t(190) },
      { state: "on", last_changed: t(100) }, { state: "off", last_changed: t(50) }, { state: "on", last_changed: t(3) },
    ]];
    return [];
  } });
  let el = await make({ show_notifications: false, entities: [{ entity: "binary_sensor.front_door", include_history: true, max_history: 3 }] }, h);
  assert.equal(rows(el).length, 3);
  assert.deepEqual(texts(el), ["On", "Off", "On"]);
  assert.match(calls[0], /filter_entity_id=binary_sensor\.front_door/);
  el = await make({ show_notifications: false, entities: [{ entity: "binary_sensor.front_door", include_history: true, max_history: 10, remove_repeats: false }] }, h);
  assert.equal(rows(el).length, 5); // unknown dropped, repeats kept
});
test("include_history failure falls back to current state", async () => {
  const h = mockHass({ callApi: async () => { throw new Error("nope"); } });
  const el = await make({ show_notifications: false, entities: [{ entity: "binary_sensor.front_door", include_history: true }] }, h);
  assert.equal(rows(el).length, 1);
});
test("compact_mode, max_height and scrollbars_enabled", async () => {
  let el = await make({ show_notifications: false, compact_mode: true, max_height: "10em", entities: ["binary_sensor.front_door"] });
  assert.ok(rows(el)[0].classList.contains("compact"));
  assert.match(el.shadowRoot.querySelector("ul").getAttribute("style"), /max-height:10em/);
  el = await make({ show_notifications: false, scrollbars_enabled: false, entities: ["binary_sensor.front_door"] });
  assert.ok(el.shadowRoot.querySelector("ul").classList.contains("clip"));
});
test("calendar_time_format and entity format", async () => {
  const el = await make({ show_notifications: false, calendars: ["calendar.family"], calendar_time_format: "time", entities: [{ entity: "binary_sensor.front_door", format: "datetime" }] });
  const times = [...el.shadowRoot.querySelectorAll("time")].map((x) => x.textContent);
  assert.ok(times.every((x) => !/ago|in \d/.test(x)), times.join("|"));
});
test("calendar_days_forward is an alias of days_ahead; calendar_days_back widens the start", async () => {
  const urls = [];
  const h = mockHass({ callApi: async (m, p) => { urls.push(p); return []; } });
  await make({ show_notifications: false, calendars: ["calendar.family"], calendar_days_forward: 0, calendar_days_back: 2 }, h);
  const q = new URL("http://x/" + urls[0]).searchParams;
  const start = new Date(q.get("start")), end = new Date(q.get("end"));
  const midnight = new Date(); midnight.setHours(24, 0, 0, 0);
  assert.equal(+end, +midnight);
  assert.ok(Date.now() - +start >= 2 * 86400000 - 1000);
});
test("notification_filter filters notifications by id; show_notification_title false shows message only", async () => {
  const h = mockHass();
  h.connection.subscribeMessage = async (cb) => {
    cb({ type: "current", notifications: {
      home_feed_a: { notification_id: "home_feed_a", title: "T", message: "Keep me", created_at: new Date().toISOString() },
      other: { notification_id: "other", title: "T2", message: "Drop me", created_at: new Date().toISOString() } } });
    return () => {};
  };
  const el = await make({ entities: [], notification_filter: "^home_feed_", show_notification_title: false }, h);
  assert.deepEqual(titles(el), ["Keep me"]);
});
test("automations use last_triggered and skip never-triggered ones", async () => {
  const h = hassWith({
    "automation.a": ST("on", { friendly_name: "Porch", last_triggered: new Date(Date.now() - 600000).toISOString() }),
    "automation.b": ST("on", { friendly_name: "Never", last_triggered: null }),
  });
  const el = await make({ show_notifications: false, entities: ["automation.a", "automation.b"] }, h);
  assert.deepEqual(titles(el), ["Porch"]);
  assert.equal(texts(el)[0], "Triggered");
});
test("timestamp sensors use the state as the time", async () => {
  const when = new Date(Date.now() + 3 * 3600000).toISOString();
  const h = hassWith({ "sensor.alarm": ST(when, { friendly_name: "Next alarm", device_class: "timestamp" }) });
  const el = await make({ show_notifications: false, entities: ["sensor.alarm"] }, h);
  assert.equal(rows(el)[0].querySelector("time").getAttribute("datetime"), when);
});
test("multiple_items expands an attribute list with timestamp_property and content_template", async () => {
  const now = Math.floor(Date.now() / 1000);
  const h = hassWith({ "sensor.reddit": ST("5", { friendly_name: "Reddit", posts: [{ title: "One", created: now - 60 }, { title: "Two", created: now - 3600 }, { title: "Three", created: now - 7200 }] }) });
  const el = await make({ show_notifications: false, entities: [{ entity: "sensor.reddit", multiple_items: true, list_attribute: "posts", timestamp_property: "created", max_items: 2, content_template: "{{title}}!" }] }, h);
  assert.deepEqual(titles(el), ["One!", "Two!"]);
});
test("multiple_items without list_attribute is a readable error", () => {
  assert.throws(() => mod.normalizeConfig({ entities: [{ entity: "sensor.a", multiple_items: true }] }), /list_attribute/);
});
test("renderTemplate and formatTime helpers", () => {
  assert.equal(mod.renderTemplate("{{a}}-{{b.c}}-{{zz}}", { a: 1 }, { b: { c: 2 } }), "1-2-");
  assert.match(mod.formatTime(new Date("2026-01-02T15:04:00"), "date", new Date(), "en"), /2026/);
});

test("all-day events use the local date, not UTC midnight (real-HA bug, 1.1.1)", async () => {
  const d = (n) => { const x = new Date(); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
  const h = mockHass({ callApi: async () => [
    { summary: "Today allday", start: { date: d(0) }, end: { date: d(1) } },
    { summary: "Tomorrow allday", start: { date: d(1) }, end: { date: d(2) } },
    { summary: "In a week", start: { date: d(7) }, end: { date: d(8) } },
  ] });
  const day = (e) => e.shadowRoot.querySelectorAll("time");
  let el = await make({ show_notifications: false, entities: [], calendars: ["calendar.family"] }, h);
  assert.deepEqual([...day(el)].map((t) => t.textContent), ["in 7 days", "tomorrow", "today"]);
  assert.equal(mod.parseCalendarStart(d(0)).getDate(), new Date().getDate());
  el = await make({ show_notifications: false, entities: [], calendars: ["calendar.family"], calendar_time_format: "time" }, h);
  assert.deepEqual([...day(el)].map((t) => t.textContent), ["All day", "All day", "All day"]);
  el = await make({ show_notifications: false, entities: [], calendars: ["calendar.family"], calendar_time_format: "datetime" }, h);
  assert.ok([...day(el)].every((t) => !/\d:\d\d/.test(t.textContent)));
});

test("history: exclude_states applied before collapsing repeats (real-HA bug, 1.1.1)", async () => {
  const t = (m) => new Date(Date.now() - m * 60000).toISOString();
  const h = mockHass({ callApi: async (m, path) => path.startsWith("history/period/") ? [[
    { state: "on", last_changed: t(50) }, { state: "unavailable", last_changed: t(40) }, { state: "on", last_changed: t(30) }, { state: "off", last_changed: t(5) },
  ]] : [] });
  const el = await make({ show_notifications: false, entities: [{ entity: "binary_sensor.front_door", include_history: true, max_history: 10, exclude_states: ["unavailable"] }] }, h);
  assert.deepEqual(texts(el), ["Off", "On"]);
});

test("editor keeps object-form entity rows and does not write defaults (real-HA bug, 1.1.1)", async () => {
  const ed = document.createElement("activity-feed-card-editor");
  ed.setConfig({ type: "custom:activity-feed-card", title: "T", entities: ["lock.a", { entity: "sensor.b", name: "Mode", include_history: true }], days_ahead: 3 });
  let cfg;
  ed.addEventListener("config-changed", (e) => (cfg = e.detail.config));
  const form = ed.querySelector("ha-form");
  form.dispatchEvent(new CustomEvent("value-changed", { detail: { value: { ...form.data, compact_mode: true } } }));
  assert.deepEqual(cfg.entities, ["lock.a", { entity: "sensor.b", name: "Mode", include_history: true }]);
  assert.equal(cfg.compact_mode, true);
  assert.equal(cfg.days_ahead, 3);
  assert.equal(cfg.type, "custom:activity-feed-card");
  for (const k of ["max_item_count", "show_icons", "empty_text", "calendar_refresh_minutes", "scrollbars_enabled"]) assert.ok(!(k in cfg), k);
  // removing a row works; adding a plain id works
  form.dispatchEvent(new CustomEvent("value-changed", { detail: { value: { ...form.data, entities: ["sensor.b", "light.c"] } } }));
  assert.deepEqual(cfg.entities, [{ entity: "sensor.b", name: "Mode", include_history: true }, "light.c"]);
});

test("cleanup: disconnect clears timers", () => {
  document.body.innerHTML = "";
  dom.window.close();
});
